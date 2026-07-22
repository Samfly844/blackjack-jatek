// =====================================================================
// TISZTA LOGIKA-FÜGGVÉNYEK (nincs bennük DOM-hivatkozás, Node-ból hívhatók)
// =====================================================================

function createDeck() {
    const suits = ['♥', '♦', '♣', '♠'];
    const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
    const deck = [];

    for (const suit of suits) {
        for (const rank of ranks) {
            deck.push({ rank, suit });
        }
    }

    return deck;
}

// Fisher-Yates keverés: minden lehetséges permutáció egyenlő eséllyel jön ki.
// (A korábbi `deck.sort(() => Math.random() - 0.5)` NEM egyenletes eloszlású.)
function shuffleDeck(inputDeck) {
    const shuffled = inputDeck.slice();

    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled;
}

function getHandValue(hand) {
    let value = 0;
    let aceCount = 0;

    for (const card of hand) {
        if (['J', 'Q', 'K'].includes(card.rank)) {
            value += 10;
        } else if (card.rank === 'A') {
            aceCount++;
            value += 11;
        } else {
            value += parseInt(card.rank, 10);
        }
    }

    // Ász "puhítása" 11-ről 1-re, amíg kell (és van még mit puhítani).
    while (value > 21 && aceCount > 0) {
        value -= 10;
        aceCount--;
    }

    return value;
}

// Természetes blackjack: KIZÁRÓLAG a kezdő 2 lapra igaz.
// Hit utáni 21 (több mint 2 lappal) sima nyerés, nem "Blackjack!".
function isNaturalBlackjack(hand) {
    return hand.length === 2 && getHandValue(hand) === 21;
}

// Kör-kiértékelés: tisztán a végleges (lezárt) kezekből számol eredményt.
// Csak akkor hívható helyesen, ha a hívó fél már tudja, hogy a kör lezárult
// (természetes blackjack a kezdő lapokon, játékos bukása, vagy az osztó
// már befejezte a húzást állásnál).
function evaluateRound(playerHand, dealerHand) {
    const playerScore = getHandValue(playerHand);
    const dealerScore = getHandValue(dealerHand);
    const playerBlackjack = isNaturalBlackjack(playerHand);
    const dealerBlackjack = isNaturalBlackjack(dealerHand);

    if (playerBlackjack && dealerBlackjack) {
        return { outcome: 'push', message: 'Mindkét fél Blackjack! Döntetlen!', playerScore, dealerScore };
    }
    if (playerBlackjack) {
        return { outcome: 'player_blackjack', message: 'Blackjack! Játékos nyert!', playerScore, dealerScore };
    }
    if (dealerBlackjack) {
        return { outcome: 'dealer_blackjack', message: 'Blackjack! Osztó nyert!', playerScore, dealerScore };
    }
    if (playerScore > 21) {
        return { outcome: 'player_bust', message: 'Játékos vesztett! (túllépte a 21-et)', playerScore, dealerScore };
    }
    if (dealerScore > 21) {
        return { outcome: 'dealer_bust', message: 'Osztó vesztett! (túllépte a 21-et)', playerScore, dealerScore };
    }
    if (playerScore > dealerScore) {
        return { outcome: 'player_win', message: 'Játékos nyert!', playerScore, dealerScore };
    }
    if (playerScore < dealerScore) {
        return { outcome: 'dealer_win', message: 'Osztó nyert!', playerScore, dealerScore };
    }
    return { outcome: 'push', message: 'Döntetlen!', playerScore, dealerScore };
}

// Melyik oldal "nyert" vizuálisan (a win/lose animáció kiválasztásához).
function getWinnerSide(outcome) {
    if (['player_win', 'dealer_bust', 'player_blackjack'].includes(outcome)) return 'player';
    if (['dealer_win', 'player_bust', 'dealer_blackjack'].includes(outcome)) return 'dealer';
    return 'push';
}

// =====================================================================
// BÖNGÉSZŐ-BOOTSTRAP (DOM, animáció, eseménykezelés)
// Node-ban a `document` nem létezik, ezért ez a blokk `require()`-nél
// nem fut le, csak a fenti tiszta függvények érhetők el importáláskor.
// =====================================================================

if (typeof document !== 'undefined') {
    (function () {
        let deck = [];
        let playerHand = [];
        let dealerHand = [];
        let roundOver = true;
        let holeCardRevealed = false;

        const playerCardsContainer = document.getElementById('player-cards');
        const dealerCardsContainer = document.getElementById('dealer-cards');
        const playerScoreEl = document.getElementById('player-score');
        const dealerScoreEl = document.getElementById('dealer-score');
        const statusEl = document.getElementById('status');
        const gameContainerEl = document.querySelector('.game-container');
        const confettiLayer = document.getElementById('confetti-layer');
        const hitBtn = document.getElementById('hit');
        const standBtn = document.getElementById('stand');
        const restartBtn = document.getElementById('restart');

        function isRedSuit(suit) {
            return suit === '♥' || suit === '♦';
        }

        function cardFaceMarkup(card) {
            return `
                <div class="top-left rank">${card.rank}</div>
                <div class="suit">${card.suit}</div>
                <div class="bottom-right rank">${card.rank}</div>
            `;
        }

        // Egyetlen kártya berepülő animációval a DOM-ba illesztése.
        // faceDown === true esetén flip-wrapper épül (osztó rejtett hole card-ja).
        function appendCard(container, card, delayIndex, faceDown, animate) {
            const shell = document.createElement('div');
            shell.className = 'card-shell';
            if (animate) {
                shell.classList.add('card-deal-anim');
                shell.style.animationDelay = `${Math.min(delayIndex, 4) * 90}ms`;
            }

            if (faceDown) {
                shell.classList.add('flip-shell');
                shell.id = 'dealer-hole-card';
                shell.innerHTML = `
                    <div class="card-flip-inner" id="dealer-hole-inner">
                        <div class="card-face card-back" aria-hidden="true"></div>
                        <div class="card-face card-front ${isRedSuit(card.suit) ? 'red' : ''}">
                            ${cardFaceMarkup(card)}
                        </div>
                    </div>
                `;
            } else {
                shell.innerHTML = `<div class="card ${isRedSuit(card.suit) ? 'red' : ''}">${cardFaceMarkup(card)}</div>`;
            }

            container.appendChild(shell);
            return shell;
        }

        function revealHoleCard() {
            const inner = document.getElementById('dealer-hole-inner');
            if (inner) {
                inner.classList.add('revealed');
            }
            holeCardRevealed = true;
        }

        function updateScores() {
            playerScoreEl.textContent = getHandValue(playerHand);

            if (holeCardRevealed) {
                dealerScoreEl.textContent = getHandValue(dealerHand);
            } else {
                const visibleCard = dealerHand[1];
                const visibleValue = visibleCard ? getHandValue([visibleCard]) : 0;
                dealerScoreEl.textContent = `${visibleValue} + ?`;
            }
        }

        function setControlsEnabled(enabled) {
            hitBtn.disabled = !enabled;
            standBtn.disabled = !enabled;
        }

        function clearConfetti() {
            confettiLayer.innerHTML = '';
        }

        function clearResultClasses() {
            gameContainerEl.classList.remove('round-win', 'round-lose', 'round-push');
        }

        function spawnConfetti() {
            const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (prefersReduced) return;

            const colors = ['#d4af37', '#f4e4a6', '#ffffff', '#7fd39a'];
            const pieceCount = 34;

            for (let i = 0; i < pieceCount; i++) {
                const piece = document.createElement('span');
                piece.className = 'confetti-piece';
                piece.style.setProperty('--x', `${Math.random() * 100}%`);
                piece.style.setProperty('--delay', `${Math.random() * 220}ms`);
                piece.style.setProperty('--duration', `${850 + Math.random() * 650}ms`);
                piece.style.setProperty('--rotate', `${Math.random() * 720 - 360}deg`);
                piece.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
                confettiLayer.appendChild(piece);
                piece.addEventListener('animationend', () => piece.remove());
            }
        }

        // Győzelem/vereség/döntetlen esetén VIZUÁLISAN eltérő animáció:
        // - player: arany izzás (glow) + konfetti
        // - dealer: piros "shake" + piros villanás
        // - push: semleges, visszafogott fényfelvillanás
        function triggerResultAnimation(side) {
            clearResultClasses();
            // reflow-kényszerítés, hogy egymást követő azonos kimenetnél is újrainduljon az animáció
            void gameContainerEl.offsetWidth;

            if (side === 'player') {
                gameContainerEl.classList.add('round-win');
                spawnConfetti();
            } else if (side === 'dealer') {
                gameContainerEl.classList.add('round-lose');
            } else {
                gameContainerEl.classList.add('round-push');
            }
        }

        function endRound(result) {
            revealHoleCard();
            updateScores();
            statusEl.textContent = result.message;
            roundOver = true;
            setControlsEnabled(false);
            triggerResultAnimation(getWinnerSide(result.outcome));
        }

        // Osztó a szabályos 17-es limitig húz, majd lezárul a kör.
        function finishRoundWithDealerPlay() {
            let dealerScore = getHandValue(dealerHand);

            while (dealerScore < 17) {
                const card = deck.pop();
                dealerHand.push(card);
                appendCard(dealerCardsContainer, card, 0, false, true);
                dealerScore = getHandValue(dealerHand);
            }

            updateScores();
            const result = evaluateRound(playerHand, dealerHand);
            endRound(result);
        }

        function startGame() {
            deck = shuffleDeck(createDeck());
            playerHand = [];
            dealerHand = [];
            roundOver = false;
            holeCardRevealed = false;

            clearConfetti();
            clearResultClasses();
            playerCardsContainer.innerHTML = '';
            dealerCardsContainer.innerHTML = '';
            statusEl.textContent = '';

            playerHand.push(deck.pop(), deck.pop());
            // dealerHand[0] = rejtett hole card, dealerHand[1] = felfedett lap
            dealerHand.push(deck.pop(), deck.pop());

            appendCard(playerCardsContainer, playerHand[0], 0, false, true);
            appendCard(playerCardsContainer, playerHand[1], 1, false, true);
            appendCard(dealerCardsContainer, dealerHand[0], 0, true, true);
            appendCard(dealerCardsContainer, dealerHand[1], 1, false, true);

            updateScores();
            setControlsEnabled(true);

            if (isNaturalBlackjack(playerHand) || isNaturalBlackjack(dealerHand)) {
                const result = evaluateRound(playerHand, dealerHand);
                endRound(result);
            }
        }

        hitBtn.addEventListener('click', function () {
            if (roundOver) return;

            const card = deck.pop();
            playerHand.push(card);
            appendCard(playerCardsContainer, card, 0, false, true);
            updateScores();

            const playerScore = getHandValue(playerHand);
            if (playerScore > 21) {
                const result = evaluateRound(playerHand, dealerHand);
                endRound(result);
            } else if (playerScore === 21) {
                // 21 hit után: sima nyerés-esély, nem "Blackjack!" — az osztó lejátssza a kezét,
                // a kör-kiértékelés (evaluateRound) a hosszabb kéz miatt automatikusan
                // kizárja a natural blackjack ágat, és helyes "sima" üzenetet ad.
                finishRoundWithDealerPlay();
            }
        });

        standBtn.addEventListener('click', function () {
            if (roundOver) return;
            finishRoundWithDealerPlay();
        });

        restartBtn.addEventListener('click', startGame);

        // Játék indítása
        startGame();
    })();
}

// =====================================================================
// NODE EXPORT GUARD — böngészőben ártalmatlan, Node-ban importálhatóvá
// teszi a tiszta logika-függvényeket (build-eszköz nélkül tesztelhető).
// =====================================================================
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        createDeck,
        shuffleDeck,
        getHandValue,
        isNaturalBlackjack,
        evaluateRound,
        getWinnerSide
    };
}
