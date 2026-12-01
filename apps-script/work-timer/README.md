# work-timer – stopky v Google Kalendáři

Doplněk Google Workspace, který se zobrazí v postranním panelu Google Kalendáře (v prohlížeči). Slouží k průběžnému sledování práce, kterou jinak zapomínám zapsat.

## Jak to funguje

- **Projekty** – klikneš na projekt (např. `[KL2] Datová správa`) a stopky běží. Volitelně dopíšeš činnost.
- **Zastavit a zapsat** – do pracovního kalendáře se zapíše událost `[KÓD] Služba – činnost` se skutečným časem začátku a konce.
- **Dnes v kalendáři** – u naplánované události klikneš na *Začít*; po zastavení se událost posune na skutečný čas a označí se „zapsáno ✓“.
- Pod 1 minutu se nic nezapíše. Po 4 hodinách doplněk upozorní, jestli jsi nezapomněla zastavit.
- Běžící stopky se pamatují v `UserProperties`, takže přežijí zavření panelu.
- Do názvu činnosti nepiš osobní údaje klientů.

## Instalace

1. Založ samostatný projekt na script.google.com, vlož `Code.gs` a `appsscript.json` (Nastavení projektu › Zobrazit manifest).
2. Vyplň `WORK_CAL_ID` a uprav seznam `PROJECTS`.
3. Implementovat › Testovat implementace › Doplněk Google Workspace › **Instalovat**.
4. Otevři Google Kalendář, v pravém panelu klikni na ikonu stopek a povol přístup.
