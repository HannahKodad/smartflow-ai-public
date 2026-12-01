/**
 * Faktura.gs – Smartflow AI: faktura z knihy faktur.
 *
 * Postup: list Faktury → vyber řádek → menu Smartflow AI → Vytvořit fakturu.
 * Skript vyplní šablonu v Docs, uloží Doc a PDF do složky ke kontrole,
 * zapíše odkaz do knihy faktur a připraví koncept e-mailu. Nic neodesílá a nic nemaže.
 */

var TZ = 'Europe/Stockholm';
var FIRST_DATA_ROW = 4;   // řádek 3 = technické klíče
var KEY_ROW = 3;

var COUNTRY_NAMES = { CZ: 'Česká republika', SE: 'Sverige', ES: 'España', SK: 'Slovensko', DE: 'Deutschland' };

var VAT_TEXTS = {
  'přenesená daňová povinnost (EU firma)': {
    label: 'DPH / Moms 0 %',
    note: 'Přenesená daňová povinnost – daň odvede odběratel. Omvänd betalningsskyldighet / Reverse charge (čl. 196 směrnice 2006/112/ES).'
  },
  'švédská moms 25 %': { label: 'Moms 25 %', note: '' },
  'mimo EU': {
    label: 'Moms 0 %',
    note: 'Služba mimo předmět švédské moms. Omsättningen är inte skattepliktig i Sverige / Outside the scope of Swedish VAT.'
  },
  'bez moms (momsbefrielse)': { label: 'Moms 0 %', note: 'Momsbefriad omsättning / VAT exempt.' }
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Smartflow AI')
    .addItem('Nová faktura – přidělit číslo', 'assignInvoiceNumber')
    .addItem('Vytvořit fakturu z vybraného řádku', 'createInvoiceFromSelection')
    .addToUi();
}

/* ---------- čtení listů ---------- */

function getSettings_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName('Nastaveni') || ss.getSheetByName('Nastavení');
  var vals = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
  var s = {};
  vals.forEach(function (r) { if (r[0]) s[String(r[0]).trim()] = r[1]; });
  return s;
}

function keyIndex_(sheet) {
  var keys = sheet.getRange(KEY_ROW, 1, 1, sheet.getLastColumn()).getValues()[0];
  var idx = {};
  keys.forEach(function (k, i) { if (k) idx[String(k).trim()] = i; });
  return idx;
}

function rowObject_(values, idx) {
  var o = {};
  Object.keys(idx).forEach(function (k) {
    var v = values[idx[k]];
    if (/date|supply_from|supply_to/.test(k)) v = parseDate_(v);
    o[k] = v;
  });
  return o;
}

/** Datum z buňky: Date, nebo text „27. 11. 2026“ / „27.11.2026“. */
function parseDate_(v) {
  if (v instanceof Date || v === '' || v === null) return v;
  if (typeof v === 'number' && v > 30000 && v < 80000) return new Date(1899, 11, 30 + Math.floor(v)); // sériové číslo dne
  var m = String(v).trim().match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/);
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : v;
}

function findClient_(clientId) {
  var sh = SpreadsheetApp.getActive().getSheetByName('Klienti');
  var idx = keyIndex_(sh);
  var data = sh.getRange(FIRST_DATA_ROW, 1, sh.getLastRow() - KEY_ROW, sh.getLastColumn()).getValues();
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][idx.client_id]).trim() === clientId) return rowObject_(data[i], idx);
  }
  return null;
}

/* ---------- přidělení čísla ---------- */

function assignInvoiceNumber() {
  var ui = SpreadsheetApp.getUi();
  var sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== 'Faktury') { ui.alert('Přepni se na list Faktury a vyber prázdný řádek.'); return; }
  var row = sh.getActiveRange().getRow();
  if (row < FIRST_DATA_ROW) { ui.alert('Vyber řádek od řádku ' + FIRST_DATA_ROW + ' níž.'); return; }
  var idx = keyIndex_(sh);
  var cell = sh.getRange(row, idx.invoice_number + 1);
  if (cell.getValue() !== '') { ui.alert('Řádek už má číslo faktury ' + cell.getValue() + '.'); return; }

  var ss = SpreadsheetApp.getActive();
  var setSh = ss.getSheetByName('Nastaveni') || ss.getSheetByName('Nastavení');
  var setVals = setSh.getRange(1, 1, setSh.getLastRow(), 2).getValues();
  var prefix = '', nextRow = -1, next = 0;
  setVals.forEach(function (r, i) {
    if (r[0] === 'invoice_prefix') prefix = String(r[1]);
    if (r[0] === 'next_invoice_number') { next = Number(r[1]); nextRow = i + 1; }
  });
  var number = Number(prefix + ('00' + next).slice(-3));
  var ok = ui.alert('Nová faktura', 'Přidělit číslo ' + number + ' řádku ' + row + '?', ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;

  cell.setValue(number);
  if (sh.getRange(row, idx.issue_date + 1).getValue() === '') sh.getRange(row, idx.issue_date + 1).setValue(new Date());
  if (idx.status !== undefined) sh.getRange(row, idx.status + 1).setValue('Koncept');
  setSh.getRange(nextRow, 2).setValue(next + 1);
}

/* ---------- faktura ---------- */

function createInvoiceFromSelection() {
  var ui = SpreadsheetApp.getUi();
  var sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== 'Faktury') { ui.alert('Přepni se na list Faktury a vyber řádek faktury.'); return; }
  var selRow = sh.getActiveRange().getRow();
  if (selRow < FIRST_DATA_ROW) { ui.alert('Vyber řádek faktury (od řádku ' + FIRST_DATA_ROW + ').'); return; }

  var idx = keyIndex_(sh);
  var lastRow = sh.getLastRow();
  var data = sh.getRange(FIRST_DATA_ROW, 1, lastRow - KEY_ROW, sh.getLastColumn()).getValues();
  var number = data[selRow - FIRST_DATA_ROW][idx.invoice_number];
  if (number === '') { ui.alert('Řádek nemá číslo faktury. Použij nejdřív „Nová faktura – přidělit číslo“.'); return; }
  number = String(number);

  // všechny řádky téže faktury = položky
  var rows = [], items = [];
  data.forEach(function (r, i) {
    if (String(r[idx.invoice_number]) === number) {
      rows.push(FIRST_DATA_ROW + i);
      items.push(rowObject_(r, idx));
    }
  });
  var head = items[0];

  // kontrola údajů
  var problems = [];
  if (!head.client_id) problems.push('chybí ID klienta');
  if (!(head.issue_date instanceof Date)) problems.push('chybí datum vystavení');
  items.forEach(function (it, i) {
    var label = 'položka ' + (i + 1) + ' (řádek ' + rows[i] + ')';
    if (!it.item_description) problems.push(label + ': chybí popis');
    if (it.quantity === '') problems.push(label + ': chybí množství');
    if (it.unit_price === '') problems.push(label + ': chybí cena za jednotku');
  });
  var client = head.client_id ? findClient_(String(head.client_id).trim()) : null;
  if (head.client_id && !client) problems.push('klient ' + head.client_id + ' není v listu Klienti');
  var regime = client ? String(client.vat_regime || '').trim() : '';
  if (client && !VAT_TEXTS[regime]) problems.push('u klienta chybí nebo nesedí Režim moms / DPH');
  var currency = client ? String(client.currency || '').trim() : '';
  if (client && ['CZK', 'EUR', 'SEK'].indexOf(currency) === -1) problems.push('u klienta chybí měna (CZK, EUR nebo SEK)');
  if (problems.length) { ui.alert('Fakturu zatím nejde vytvořit', '• ' + problems.join('\n• '), ui.ButtonSet.OK); return; }

  if (head.pdf_url) {
    var again = ui.alert('Faktura ' + number + ' už má PDF',
      'Vytvořit novou verzi? Stará zůstane na Drive, nic se nemaže.', ui.ButtonSet.YES_NO);
    if (again !== ui.Button.YES) return;
  }

  var s = getSettings_();
  var due = head.due_date_manual instanceof Date ? head.due_date_manual : head.due_date;
  if (!(due instanceof Date)) { ui.alert('Chybí datum splatnosti (zkontroluj Splatnost u klienta).'); return; }

  var subtotal = 0, vatSum = 0;
  items.forEach(function (it) {
    var line = Number(it.quantity) * Number(it.unit_price);
    subtotal += line;
    vatSum += line * (Number(it.vat_rate) || 0);
  });
  subtotal = round2_(subtotal); vatSum = round2_(vatSum);
  var total = round2_(subtotal + vatSum);

  var isCZ = String(client.country).trim() === 'CZ';
  var supply = fmtDate_(head.supply_from);
  if (head.supply_to instanceof Date) supply = supply ? supply + ' – ' + fmtDate_(head.supply_to) : fmtDate_(head.supply_to);

  var values = {
    invoice_number: number,
    seller_name: s.seller_name,
    seller_trade_name: s.seller_trade_name,
    seller_address: s.seller_address,
    seller_org_number: s.seller_org_number,
    vat_number_seller: s.vat_number_seller,
    seller_email: s.seller_email,
    seller_phone: isCZ ? s.seller_phone_cz : s.seller_phone_se,
    f_tax_text: s.f_tax_text,
    client_name: client.client_name,
    client_street: client.address_street,
    client_city: [client.address_postcode, client.address_city].filter(String).join(' '),
    client_country: COUNTRY_NAMES[String(client.country).trim()] || client.country,
    client_reg_number: idText_(client.reg_number),
    client_vat_number: client.vat_number,
    client_contact: client.contact_name,
    issue_date: fmtDate_(head.issue_date),
    due_date: fmtDate_(due),
    supply_period: supply || fmtDate_(head.issue_date),
    currency: currency,
    subtotal: fmtMoney_(subtotal),
    vat_label: VAT_TEXTS[regime].label,
    vat_amount: fmtMoney_(vatSum),
    total: fmtMoney_(total),
    vat_note: VAT_TEXTS[regime].note
  };
  var pay = paymentLines_(s, currency, number, total);
  var qrBlob = null;
  if (currency === 'CZK') {
    var spayd = spayd_(s, number, total, due);
    qrBlob = Utilities.newBlob(toSignedBytes_(qrPngBytes(qrMatrix(spayd), 8, 4)), 'image/png', 'qr_' + number + '.png');
    values.qr_caption = 'QR Platba';
  } else {
    values.qr_caption = '';
  }

  // dokument
  var folder = outputFolder_(s.output_folder);
  var clientShort = String(client.client_name).split(' ')[0].replace(/[^\wÀ-ž-]/g, '');
  var baseName = 'fa_' + number + '_' + clientShort;
  var name = head.pdf_url ? baseName + '_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmm') : baseName;
  var copy = DriveApp.getFileById(s.invoice_template_id).makeCopy(name, folder);
  var doc = DocumentApp.openById(copy.getId());
  var body = doc.getBody();

  fillItems_(body, items, currency);
  fillPayment_(body, pay);
  ['client_reg_number', 'client_vat_number', 'client_contact'].forEach(function (k) {
    if (!values[k]) removeParagraphWith_(body, k);
  });
  fillQr_(body, qrBlob);
  if (!values.vat_note) removeParagraphWith_(body, 'vat_note');

  [body, doc.getHeader(), doc.getFooter()].forEach(function (part) {
    if (!part) return;
    Object.keys(values).forEach(function (k) { replaceAll_(part, k, values[k]); });
  });
  doc.saveAndClose();

  var pdf = folder.createFile(copy.getAs(MimeType.PDF).setName(name + '.pdf'));

  // zápis do knihy faktur
  sh.getRange(rows[0], idx.pdf_url + 1).setValue(pdf.getUrl());
  if (idx.status !== undefined) rows.forEach(function (r) { sh.getRange(r, idx.status + 1).setValue('Ke kontrole'); });

  // koncept e-mailu (neodesílá se)
  var to = String(client.billing_email || client.contact_email || '').trim();
  var mail = mailText_(client, number, values, isCZ, s);
  GmailApp.createDraft(to, mail.subject, mail.body, { attachments: [pdf.getBlob()], name: s.seller_name + ' – ' + s.seller_trade_name });

  ui.alert('Faktura ' + number + ' je připravená ke kontrole',
    'PDF: ' + pdf.getUrl() + '\nDokument k úpravě: ' + copy.getUrl() +
    '\n\nKoncept e-mailu je v Gmailu' + (to ? ' (pro ' + to + ').' : ' bez příjemce – u klienta chybí e-mail.') +
    '\nPo kontrole ho odešli sama a stav změň na Odesláno.', ui.ButtonSet.OK);
}

/* ---------- části dokumentu ---------- */

function fillItems_(body, items, currency) {
  var found = body.findText('\\{\\{item_description\\}\\}');
  if (!found) return;
  var row = found.getElement();
  while (row.getType() !== DocumentApp.ElementType.TABLE_ROW) row = row.getParent();
  var table = row.getParent();
  var at = table.getChildIndex(row);
  items.forEach(function (it, i) {
    var r = table.insertTableRow(at + 1 + i, row.copy());
    var line = Number(it.quantity) * Number(it.unit_price);
    replaceAll_(r, 'item_description', it.item_description);
    replaceAll_(r, 'quantity', fmtNumber_(it.quantity));
    replaceAll_(r, 'unit', it.unit);
    replaceAll_(r, 'unit_price', fmtMoney_(it.unit_price));
    replaceAll_(r, 'item_total', fmtMoney_(line));
  });
  table.removeRow(at); // jen prázdný řádek šablony v kopii dokumentu
}

function fillPayment_(body, pay) {
  for (var n = 1; n <= 6; n++) {
    var line = pay[n - 1];
    if (line) {
      replaceAll_(body, 'pay_label_' + n, line[0]);
      replaceAll_(body, 'pay_value_' + n, line[1]);
    } else {
      var f = body.findText('\\{\\{pay_label_' + n + '\\}\\}');
      if (!f) continue;
      var row = f.getElement();
      while (row.getType() !== DocumentApp.ElementType.TABLE_ROW) row = row.getParent();
      row.removeFromParent();
    }
  }
}

function fillQr_(body, blob) {
  var f = body.findText('\\{\\{qr_code\\}\\}');
  if (!f) return;
  var text = f.getElement().asText();
  var para = text.getParent();
  text.deleteText(f.getStartOffset(), f.getEndOffsetInclusive());
  if (blob) {
    var img = para.asParagraph().insertInlineImage(0, blob);
    img.setWidth(115).setHeight(115);
  }
}

function removeParagraphWith_(body, key) {
  var f = body.findText('\\{\\{' + key + '\\}\\}');
  if (!f) return;
  var p = f.getElement();
  while (p.getType() !== DocumentApp.ElementType.PARAGRAPH) p = p.getParent();
  try { p.removeFromParent(); } catch (e) { p.asParagraph().setText(''); }
}

function replaceAll_(el, key, value) {
  var v = value === null || value === undefined ? '' : String(value);
  v = v.replace(/\\/g, '\\\\').replace(/\$/g, '\\$');
  el.replaceText('\\{\\{' + key + '\\}\\}', v);
}

/* ---------- platba ---------- */

function paymentLines_(s, currency, number, total) {
  var amount = fmtMoney_(total) + ' ' + currency;
  if (currency === 'CZK') return [
    ['Banka', s.bank_czk_name],
    ['Číslo účtu', s.bank_czk_account],
    ['IBAN', s.iban_czk],
    ['BIC', s.bic_czk],
    ['Variabilní symbol', number],
    ['Částka', amount]
  ];
  if (currency === 'EUR') return [
    ['Banka', s.bank_eur_name],
    ['IBAN', s.iban_eur],
    ['BIC', s.bic_eur],
    ['Adresa banky', s.bank_eur_address],
    ['Zpráva pro příjemce', 'Faktura ' + number],
    ['Částka', amount]
  ];
  return [
    ['Swish', s.swish_number],
    ['Bank', s.bank_sek_name],
    ['Bankkonto', s.bank_sek_account],
    ['IBAN', s.iban_sek],
    ['Meddelande', 'Faktura ' + number],
    ['Belopp', amount]
  ];
}

function spayd_(s, number, total, due) {
  var iban = String(s.iban_czk).replace(/\s/g, '');
  var bic = String(s.bic_czk || '').replace(/\s/g, '');
  var msg = ('Faktura ' + number + ' ' + s.seller_trade_name).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\*/g, '');
  var name = String(s.seller_name).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  return ['SPD', '1.0',
    'ACC:' + iban + (bic ? '+' + bic : ''),
    'AM:' + total.toFixed(2),
    'CC:CZK',
    'DT:' + Utilities.formatDate(due, TZ, 'yyyyMMdd'),
    'X-VS:' + number,
    'MSG:' + msg.slice(0, 60),
    'RN:' + name.slice(0, 35)
  ].join('*');
}

/* ---------- e-mail ---------- */

function mailText_(client, number, v, isCZ, s) {
  var hello = client.contact_name ? String(client.contact_name).split(' ')[0] : '';
  if (isCZ) {
    return {
      subject: 'Faktura ' + number + ' – ' + s.seller_trade_name,
      body: 'Dobrý den' + (hello ? ' ' + hello : '') + ',\n\n' +
        'v příloze posílám fakturu č. ' + number + ' na ' + v.total + ' ' + v.currency +
        ' se splatností ' + v.due_date + '.\n\n' +
        'Děkuji a přeji hezký den,\n' + s.seller_name + '\n' + s.seller_trade_name
    };
  }
  return {
    subject: 'Faktura ' + number + ' – ' + s.seller_trade_name,
    body: 'Hej' + (hello ? ' ' + hello : '') + ',\n\n' +
      'här kommer faktura nr ' + number + ' på ' + v.total + ' ' + v.currency +
      ' med förfallodag ' + v.due_date + '.\n\n' +
      'Tack och vänliga hälsningar,\n' + s.seller_name + '\n' + s.seller_trade_name
  };
}

/* ---------- pomocné ---------- */

function outputFolder_(value) {
  var v = String(value || '').trim();
  if (/^[\w-]{20,}$/.test(v)) return DriveApp.getFolderById(v);
  var it = DriveApp.getFoldersByName(v);
  if (it.hasNext()) return it.next();
  throw new Error('Složku „' + v + '“ jsem nenašla. Do Nastavení (output_folder) dej ID složky.');
}

function round2_(n) { return Math.round(n * 100) / 100; }

function fmtDate_(d) { return d instanceof Date ? Utilities.formatDate(d, TZ, 'd. M. yyyy') : ''; }

function fmtMoney_(n) {
  var parts = Number(n).toFixed(2).split('.');
  return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ',' + parts[1];
}

function fmtNumber_(n) {
  var x = Number(n);
  return x % 1 === 0 ? String(x) : String(x).replace('.', ',');
}

function idText_(v) {
  if (v === '' || v === null || v === undefined) return '';
  return typeof v === 'number' ? String(Math.round(v)) : String(v);
}

function toSignedBytes_(arr) {
  return arr.map(function (b) { return b > 127 ? b - 256 : b; });
}
