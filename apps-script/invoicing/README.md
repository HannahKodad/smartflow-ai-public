# invoicing – faktura z karty klienta

Skript vázaný na tabulku (karta klienta / kniha faktur v Google Sheets). Přidá menu **Smartflow AI**:

- **Nová faktura – přidělit číslo** – vezme další číslo z `Nastaveni` a zapíše ho k vybraným řádkům.
- **Vytvořit fakturu z vybraného řádku** – vyplní šablonu v Google Docs (položky, platební údaje, QR Platba), uloží Doc a PDF do složky ke kontrole, zapíše odkaz `pdf_url`, nastaví stav „Ke kontrole“ a připraví koncept e-mailu v Gmailu. Nic neodesílá.
- **Doplnit kurzy SEK (Riksbank)** – k datu vystavení doplní kurz SEK (API Riksbank SWEA).
- **Podklady pro hlášení (čtvrtletí / rok)** – vytvoří list s přehledem pro periodisk sammanställning a rutor v momsdeklaration.

## Soubory

| Soubor | Obsah |
|---|---|
| `Faktura.gs` | menu, čísla faktur, vyplnění šablony, PDF, koncept e-mailu |
| `Qr.gs` | QR kód a PNG čistě v JavaScriptu (bez online služby) |
| `Hlaseni.gs` | kurzy SEK a podklady pro hlášení |

## Co tabulka potřebuje

- **List `Faktury`** – řádek 3 obsahuje technické klíče sloupců, data od řádku 4. Používané klíče mimo jiné: `invoice_number`, `client_id`, `issue_date`, `due_date`, `supply_from`, `supply_to`, `item_description`, `quantity`, `unit`, `unit_price`, `vat_rate`, `exchange_rate_sek`, `pdf_url`, `status`.
- **List `Klienti`** – stejný princip (klíče v řádku 3): `client_id`, `client_name`, `reg_number`, `vat_number`, `vat_regime`, `country`, `currency`, `address_street`, `address_postcode`, `address_city`, `contact_name`, `contact_email`, `billing_email`.
- **List `Nastaveni`** – dvojice klíč / hodnota: údaje dodavatele (`seller_name`, `seller_trade_name`, `seller_org_number`, `vat_number_seller`, `seller_address`, `seller_email`, telefony), bankovní údaje (`iban_czk`, `iban_eur`, `iban_sek`, `bic_*`, …), `invoice_template_id` (ID šablony v Docs) a `output_folder` (ID složky ke kontrole).

Šablona faktury v Google Docs obsahuje zástupné texty se stejnými názvy klíčů (např. `invoice_number`, `item_description`, `pay_label_1`).

## Režimy DPH

Režim se bere ze sloupce `vat_regime` klienta (`VAT_TEXTS` v `Faktura.gs` a `REGIME_BOX` v `Hlaseni.gs`). Jsou nastavené pro švédskou enskild firma – před použitím si je ověř.
