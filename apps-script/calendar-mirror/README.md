# calendar-mirror – rodinné časy jako „busy“

Samostatný projekt Apps Script. Jednou denně (kolem 5:00) projde odebírané kalendáře (např. rodinné iCloud kalendáře přidané v Google Kalendáři přes *Přidat kalendář › Z adresy URL*) a do jednoho Google kalendáře zapíše jejich časy s názvem **busy**. Klient, se kterým sdílíš pracovní kalendář, tak vidí, že jsi zaneprázdněná, ale nevidí proč.

## Jak to funguje

- Každá kopie si v tagu `src` pamatuje, ze které události vznikla. Při dalším běhu se kopie jen upraví (nový čas), nic se nezdvojí.
- Když zdrojová událost zmizí nebo se přesune, kopie se nesmaže, jen dostane název **busy – ke kontrole**.
- Funkce `smazatKeKontrole` (spouští jen člověk ručně) smaže jen záznamy „busy – ke kontrole“, které vytvořil tento skript.

## Nastavení

1. V `MIRRORS` vyplň ID odebíraných kalendářů (Google Kalendář › Nastavení kalendáře › Integrovat kalendář › ID kalendáře).
2. Spusť jednou `setup` – založí kalendář (pokud neexistuje), denní spouštěč a provede první porovnání.
3. Výsledek najdeš v Protokolu spuštění: počet nových, upravených a „ke kontrole“.
