// =====================================================================
// QA-SENTINEL — Node-alapú logika-tesztek a 21.js tiszta függvényeire.
// Futtatás: node --test ".superpowers/21.logic.test.js"
// (vagy a mappából: node --test 21.logic.test.js)
//
// A tesztek a task-brief.md 3. pontjának "Kész akkor, ha" kritériumait
// fedik le: Fisher-Yates keverés statisztikai ellenőrzése, getHandValue
// ász-edge-case-ek, és a természetes blackjack szigorú (2 lapos) szabálya.
// =====================================================================

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const {
    createDeck,
    shuffleDeck,
    getHandValue,
    isNaturalBlackjack,
    evaluateRound,
    getWinnerSide
} = require(path.join(__dirname, '..', '21.js'));

// ---------------------------------------------------------------------
// Determinisztikus, seedelt PRNG (mulberry32), hogy a shuffle statisztikai
// ellenőrzése reprodukálható legyen (nincs flaky teszt valós Math.random-on).
// ---------------------------------------------------------------------
function mulberry32(seed) {
    let a = seed;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function chiSquareUniform(counts, expected) {
    let chi = 0;
    for (const c of counts) {
        chi += Math.pow(c - expected, 2) / expected;
    }
    return chi;
}

// A régi, torz minta (deck.sort(() => Math.random() - 0.5)) helyi
// újraimplementálása KIZÁRÓLAG a kontraszt-teszthez (nem a 21.js-t módosítja).
// Ezzel bizonyítjuk, hogy a khi-négyzet küszöb ténylegesen elkapja a
// nem-egyenletes eloszlású keverést, ha valaki visszavezetné a régi hibát.
function legacyBiasedShuffle(inputDeck, rng) {
    const shuffled = inputDeck.slice();
    shuffled.sort(() => rng() - 0.5);
    return shuffled;
}

// Segédfüggvény: N próba alatt hova kerül a pakli 0. indexű lapja végül,
// majd khi-négyzet illeszkedésvizsgálat az egyenletes eloszláshoz (52 zsáner).
function measureFinalPositionChiSquare(shuffleFn, seed, trials) {
    const rng = mulberry32(seed);
    const deck = createDeck();
    const trackedCard = deck[0];
    const positionCounts = new Array(deck.length).fill(0);

    for (let t = 0; t < trials; t++) {
        const shuffled = shuffleFn(deck, rng);
        const pos = shuffled.findIndex(
            (c) => c.rank === trackedCard.rank && c.suit === trackedCard.suit
        );
        positionCounts[pos]++;
    }

    const expected = trials / deck.length;
    return chiSquareUniform(positionCounts, expected);
}

// df = 51 (52 pozíció - 1) esetén a khi-négyzet kritikus érték alpha=0.01-nél
// kb. 76.15, alpha=0.001-nél kb. 86.66. A 100-as küszöb bőven a valódi
// Fisher-Yates megfigyelt értéke (kalibrációnál 30-52) fölött, de jóval a
// torz sort-alapú keverés megfigyelt értéke (kalibrációnál 4400+) alatt van
// — tehát nem flaky, de érdemben elkapja a regressziót.
const CHI_SQUARE_UNIFORM_THRESHOLD = 100;

// =====================================================================
// createDeck
// =====================================================================

test('createDeck: pontosan 52 egyedi lapot ad vissza, 4 szín x 13 rang', () => {
    const deck = createDeck();
    assert.equal(deck.length, 52);

    const unique = new Set(deck.map((c) => `${c.rank}${c.suit}`));
    assert.equal(unique.size, 52);

    const suits = new Set(deck.map((c) => c.suit));
    assert.deepEqual([...suits].sort(), ['♠', '♣', '♦', '♥'].sort());

    const ranksPerSuit = deck.filter((c) => c.suit === '♠').map((c) => c.rank);
    assert.deepEqual(
        ranksPerSuit,
        ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
    );
});

// =====================================================================
// shuffleDeck — Fisher-Yates, NEM a deck.sort(() => Math.random()-0.5) minta
// =====================================================================

test('shuffleDeck: nem mutálja az eredeti bemeneti tömböt', () => {
    const original = createDeck();
    const originalCopy = original.slice();
    shuffleDeck(original);
    assert.deepEqual(original, originalCopy, 'az input pakli nem változhat (nem in-place)');
});

test('shuffleDeck: a kimenet az eredeti 52 lap egy permutációja (nincs vesztés/duplikáció)', () => {
    const deck = createDeck();
    const shuffled = shuffleDeck(deck);

    assert.equal(shuffled.length, 52);
    const originalSet = new Set(deck.map((c) => `${c.rank}${c.suit}`));
    const shuffledSet = new Set(shuffled.map((c) => `${c.rank}${c.suit}`));
    assert.equal(shuffledSet.size, 52);
    assert.deepEqual([...shuffledSet].sort(), [...originalSet].sort());
});

test('shuffleDeck: statisztikailag egyenletes eloszlású (khi-négyzet illeszkedésvizsgálat, seedelt RNG)', () => {
    // shuffleDeck jelenleg a rng()-t nem paraméterként várja, hanem
    // Math.random()-t hívja belül — ezért a determinizmushoz Math.random-ot
    // ideiglenesen lecseréljük a seedelt generátorra a hívás idejére.
    const rng = mulberry32(42);
    const originalRandom = Math.random;
    Math.random = rng;

    let chi;
    try {
        const deck = createDeck();
        const trackedCard = deck[0];
        const trials = 20000;
        const positionCounts = new Array(deck.length).fill(0);

        for (let t = 0; t < trials; t++) {
            const shuffled = shuffleDeck(deck);
            const pos = shuffled.findIndex(
                (c) => c.rank === trackedCard.rank && c.suit === trackedCard.suit
            );
            positionCounts[pos]++;
        }

        const expected = trials / deck.length;
        chi = chiSquareUniform(positionCounts, expected);
    } finally {
        Math.random = originalRandom;
    }

    assert.ok(
        chi < CHI_SQUARE_UNIFORM_THRESHOLD,
        `khi-négyzet statisztika (${chi.toFixed(2)}) túl magas a küszöbhöz (${CHI_SQUARE_UNIFORM_THRESHOLD}) képest — ` +
            'ez torz (nem Fisher-Yates jellegű) keverésre utalna'
    );
});

test('KONTRASZT-BIZONYÍTÉK: a régi deck.sort(() => Math.random()-0.5) minta MEGBUKIK ugyanezen a küszöbön', () => {
    // Ez a teszt nem a 21.js-t hívja, hanem a régi, hibás mintát reprodukálja
    // helyben — azért, hogy konkrét bizonyítékot adjunk arra, hogy a fenti
    // khi-négyzet küszöb ténylegesen érzékeny a regresszióra, nem csak
    // véletlenül enged át mindent.
    const chi = measureFinalPositionChiSquare(legacyBiasedShuffle, 42, 20000);
    assert.ok(
        chi > CHI_SQUARE_UNIFORM_THRESHOLD,
        `a régi sort-alapú keverésnek megbízhatóan MAGASABB khi-négyzetet kellene adnia (${chi.toFixed(2)}), ` +
            `mint a küszöb (${CHI_SQUARE_UNIFORM_THRESHOLD}) — ha ez nem teljesül, a küszöb nem alkalmas a regresszió elkapására`
    );
});

// =====================================================================
// getHandValue / ász-kezelés edge case-ek
// =====================================================================

test('getHandValue: A + K = 21', () => {
    const hand = [{ rank: 'A', suit: '♠' }, { rank: 'K', suit: '♥' }];
    assert.equal(getHandValue(hand), 21);
});

test('getHandValue: A + A + 9 = 21 (egyik ász puhítva 1-re)', () => {
    const hand = [{ rank: 'A', suit: '♠' }, { rank: 'A', suit: '♥' }, { rank: '9', suit: '♦' }];
    assert.equal(getHandValue(hand), 21);
});

test('getHandValue: A + A + A = 13 (két ász puhítva)', () => {
    const hand = [
        { rank: 'A', suit: '♠' },
        { rank: 'A', suit: '♥' },
        { rank: 'A', suit: '♦' }
    ];
    assert.equal(getHandValue(hand), 13);
});

test('getHandValue: 5 lapos kéz, összesen 21, ász nélkül', () => {
    const hand = [
        { rank: '2', suit: '♠' },
        { rank: '3', suit: '♥' },
        { rank: '4', suit: '♦' },
        { rank: '5', suit: '♣' },
        { rank: '7', suit: '♠' }
    ];
    assert.equal(getHandValue(hand), 21);
});

test('getHandValue: üres kéz értéke 0', () => {
    assert.equal(getHandValue([]), 0);
});

test('getHandValue: egyetlen ász értéke 11', () => {
    assert.equal(getHandValue([{ rank: 'A', suit: '♠' }]), 11);
});

test('getHandValue: K + K + K = 30 (bukás, nincs mit puhítani)', () => {
    const hand = [{ rank: 'K', suit: '♠' }, { rank: 'K', suit: '♥' }, { rank: 'K', suit: '♦' }];
    assert.equal(getHandValue(hand), 30);
});

// =====================================================================
// isNaturalBlackjack — KIZÁRÓLAG kezdő 2 lapos 21-re igaz
// =====================================================================

test('isNaturalBlackjack: 2 lapos A+K 21 -> true', () => {
    const hand = [{ rank: 'A', suit: '♠' }, { rank: 'K', suit: '♥' }];
    assert.equal(isNaturalBlackjack(hand), true);
});

test('isNaturalBlackjack: 3 lapos (hit utáni) 21 -> false', () => {
    const hand = [
        { rank: '7', suit: '♠' },
        { rank: '7', suit: '♥' },
        { rank: '7', suit: '♦' }
    ];
    assert.equal(getHandValue(hand), 21, 'előfeltétel: a kéz értéke valóban 21');
    assert.equal(isNaturalBlackjack(hand), false);
});

test('isNaturalBlackjack: 2 lapos, de nem 21 -> false', () => {
    const hand = [{ rank: '9', suit: '♠' }, { rank: '8', suit: '♥' }];
    assert.equal(isNaturalBlackjack(hand), false);
});

test('isNaturalBlackjack: üres kéz -> false', () => {
    assert.equal(isNaturalBlackjack([]), false);
});

// =====================================================================
// evaluateRound — kör-kiértékelés
// =====================================================================

test('evaluateRound: játékos natural BJ, osztó nem BJ -> player_blackjack', () => {
    const player = [{ rank: 'A', suit: '♠' }, { rank: 'K', suit: '♥' }];
    const dealer = [{ rank: '9', suit: '♦' }, { rank: '8', suit: '♣' }];
    const result = evaluateRound(player, dealer);
    assert.equal(result.outcome, 'player_blackjack');
    assert.match(result.message, /Blackjack/);
});

test('evaluateRound: mindkét fél natural BJ -> push, döntetlen-üzenet', () => {
    const player = [{ rank: 'A', suit: '♠' }, { rank: 'K', suit: '♥' }];
    const dealer = [{ rank: 'A', suit: '♦' }, { rank: 'Q', suit: '♣' }];
    const result = evaluateRound(player, dealer);
    assert.equal(result.outcome, 'push');
    assert.match(result.message, /Blackjack/);
    assert.match(result.message, /Döntetlen/);
});

test('evaluateRound: osztó natural BJ, játékos nem -> dealer_blackjack', () => {
    const player = [{ rank: '9', suit: '♠' }, { rank: '8', suit: '♥' }];
    const dealer = [{ rank: 'A', suit: '♦' }, { rank: 'K', suit: '♣' }];
    const result = evaluateRound(player, dealer);
    assert.equal(result.outcome, 'dealer_blackjack');
});

test('evaluateRound: KRITIKUS REGRESSZIÓ — hit utáni 21 (3+ lap) NEM blackjack, sima nyerés', () => {
    // A player 3 lappal ér el 21-et (hit után), a dealer 2 lappal 20-at (nem BJ).
    // A régi hiba (21.js korábbi 83-86. sora, render()-ben) bármely 21-et
    // "Blackjack!"-nek jelzett a lapszámtól függetlenül. Az evaluateRound-nak
    // itt 'player_win'-t kell adnia, NEM 'player_blackjack'-et.
    const player = [
        { rank: '7', suit: '♠' },
        { rank: '7', suit: '♥' },
        { rank: '7', suit: '♦' }
    ]; // 21, de 3 lappal
    const dealer = [{ rank: 'K', suit: '♣' }, { rank: 'Q', suit: '♠' }]; // 20
    const result = evaluateRound(player, dealer);

    assert.equal(result.outcome, 'player_win', 'a hit utáni 21 sima nyerés, nem natural blackjack');
    assert.doesNotMatch(result.message, /Blackjack/, 'az üzenet nem tartalmazhatja a "Blackjack" szót');
});

test('evaluateRound: játékos bukás (>21) -> player_bust, függetlenül az osztó kezétől', () => {
    const player = [
        { rank: 'K', suit: '♠' },
        { rank: 'Q', suit: '♥' },
        { rank: '5', suit: '♦' }
    ]; // 25
    const dealer = [{ rank: '9', suit: '♣' }, { rank: '8', suit: '♠' }]; // 17
    const result = evaluateRound(player, dealer);
    assert.equal(result.outcome, 'player_bust');
});

test('evaluateRound: osztó bukás (>21), játékos nem bukott -> dealer_bust', () => {
    const player = [{ rank: '9', suit: '♣' }, { rank: '8', suit: '♠' }]; // 17
    const dealer = [
        { rank: 'K', suit: '♠' },
        { rank: 'Q', suit: '♥' },
        { rank: '5', suit: '♦' }
    ]; // 25
    const result = evaluateRound(player, dealer);
    assert.equal(result.outcome, 'dealer_bust');
});

test('evaluateRound: játékos magasabb pontszám, nincs bukás/BJ -> player_win', () => {
    const player = [{ rank: 'K', suit: '♠' }, { rank: '9', suit: '♥' }]; // 19
    const dealer = [{ rank: '9', suit: '♣' }, { rank: '8', suit: '♠' }]; // 17
    const result = evaluateRound(player, dealer);
    assert.equal(result.outcome, 'player_win');
});

test('evaluateRound: osztó magasabb pontszám, nincs bukás/BJ -> dealer_win', () => {
    const player = [{ rank: '9', suit: '♣' }, { rank: '8', suit: '♠' }]; // 17
    const dealer = [{ rank: 'K', suit: '♠' }, { rank: '9', suit: '♥' }]; // 19
    const result = evaluateRound(player, dealer);
    assert.equal(result.outcome, 'dealer_win');
});

test('evaluateRound: egyenlő pontszám, egyik sem BJ -> push', () => {
    const player = [{ rank: 'K', suit: '♣' }, { rank: '9', suit: '♠' }]; // 19
    const dealer = [{ rank: 'Q', suit: '♠' }, { rank: '9', suit: '♥' }]; // 19
    const result = evaluateRound(player, dealer);
    assert.equal(result.outcome, 'push');
});

// =====================================================================
// getWinnerSide
// =====================================================================

test('getWinnerSide: player-oldali kimenetek mind "player"-t adnak', () => {
    assert.equal(getWinnerSide('player_win'), 'player');
    assert.equal(getWinnerSide('dealer_bust'), 'player');
    assert.equal(getWinnerSide('player_blackjack'), 'player');
});

test('getWinnerSide: dealer-oldali kimenetek mind "dealer"-t adnak', () => {
    assert.equal(getWinnerSide('dealer_win'), 'dealer');
    assert.equal(getWinnerSide('player_bust'), 'dealer');
    assert.equal(getWinnerSide('dealer_blackjack'), 'dealer');
});

test('getWinnerSide: push és ismeretlen kimenet is "push"-ot ad (fallback)', () => {
    assert.equal(getWinnerSide('push'), 'push');
    assert.equal(getWinnerSide('valami_ismeretlen'), 'push');
});
