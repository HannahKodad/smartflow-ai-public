# apps-script

Google Apps Script automations that Smartflow AI uses in its own daily work. They follow the same principles as everything else in this repository: the human has the last word, nothing is deleted by a script, and data stays where it belongs.

Code comments, menus and the folder READMEs are in Czech.

| Folder | What it does |
| --- | --- |
| [`invoicing/`](invoicing/) | Turns a row in the invoice book (Google Sheets) into an invoice in Google Docs and PDF with a payment QR code, saves it to a review folder and prepares a Gmail draft. Adds SEK exchange rates from the Riksbank and builds an overview for the Swedish VAT reports (periodisk sammanställning, momsdeklaration). |
| [`calendar-mirror/`](calendar-mirror/) | Once a day copies the times of subscribed calendars (for example family iCloud calendars) into one Google calendar as "busy", without any details. |
| [`work-timer/`](work-timer/) | Google Workspace add-on in the Calendar side panel: Start/Stop writes the time actually worked as a calendar event. |

## How the principles show up in the code

- **Nothing is sent automatically.** An invoice ends up as a Gmail draft and a file in a review folder.
- **Nothing is deleted.** Changed or removed items are only marked (e.g. "busy – ke kontrole"); a person deletes them.
- **No external services for sensitive data.** The QR code is generated inside the script. Only the currency and date are sent to the Riksbank.
- **No personal data in the code.** IDs of calendars, folders and templates, and bank details, live in a settings sheet or as `YOUR_…` placeholders.

## Setup in short

1. Create a project at [script.google.com](https://script.google.com) (for invoicing: from the spreadsheet, Extensions › Apps Script).
2. Copy the `.gs` files (for the add-on also `appsscript.json`; turn on "Show manifest" in Project settings).
3. Replace the `YOUR_…` placeholders.
4. Run the function named in the folder README and approve access.

The VAT texts in `invoicing/` reflect a Swedish sole trader (enskild firma). They are not tax advice; check the rules with your accountant or tax authority.
