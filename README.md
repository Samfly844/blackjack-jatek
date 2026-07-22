# Blackjack (21)

Böngészőben futó, build-eszköz nélküli Blackjack játék, vanilla HTML/CSS/JavaScript-ben.

## Funkciók

- Helyes Blackjack-szabályok: Fisher-Yates keverés, ász-kezelés, természetes blackjack csak a kezdő két lapra
- Rejtett osztó-lap ("hole card"), ami a kör végén fordul fel
- Animált kártyaosztás és lapfordítás
- Vizuálisan elkülönülő győzelem-, vereség- és döntetlen-animáció
- `prefers-reduced-motion` és `aria-live` támogatás

## Futtatás

Nyisd meg a `21.html` fájlt a böngésződben — nincs szükség szerverre vagy build lépésre.

## Tesztek

A tiszta játéklogika (keverés, kéz-érték számítás, kör-kiértékelés) Node-ból is tesztelhető:

```bash
node --test tests/logic.test.js
```
