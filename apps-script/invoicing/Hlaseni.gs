/**
 * Hlaseni.gs – kurzy SEK a podklady pro hlášení (periodisk sammanställning, momsdeklaration).
 *
 * Kurz: Riksbank, poslední zveřejněný kurz k datu vystavení faktury (SEK za 1 jednotku měny).
 * Do Riksbank odchází jen měna a datum, žádné údaje o klientech.
 * Nic se nemaže: list s přehledem se jen vytvoří, nebo po potvrzení přepíše (je odvozený z knihy faktur).
 */

var FX_DATE_KEY = 'issue_date';  // podle kterého data se bere kurz (stejné datum určuje čtvrtletí)

var REGIME_BOX = {
  'přenesená daňová povinnost (EU firma)': { box: '39', text: 'Försäljning av tjänster till näringsidkare i annat EU-land (huvudregeln)' },
  'švédská moms 25 %': { box: '05', text: 'Momspliktig försäljning (moms 25 % v rutě 10)' },
  'mimo EU': { box: '40', text: 'Övrig försäljning av tjänster omsatta utom landet' },
  'bez moms (momsbefrielse)': { box: '42', text: 'Övrig försäljning m.m.' }
};

/* ---------- kurzy ---------- */

function fillExchangeRates() {
  var ui = SpreadsheetApp.getUi();
  var sh = SpreadsheetApp.getActive().getSheetByName('Faktury');
  var idx = keyIndex_(sh);
  var n = sh.getLastRow() - KEY_ROW;
  var data = sh.getRange(FIRST_DATA_ROW, 1, n, sh.getLastColumn()).getValues();
  var rateCol = idx.exchange_rate_sek + 1;

  // co je potřeba
  var need = {};   // měna → {min, max}
  var todo = [];
  data.forEach(function (r, i) {
    var o = rowObject_(r, idx);
    var cur = String(o.currency || '').trim();
    var d = o[FX_DATE_KEY];
    if (o.exchange_rate_sek !== '' || !cur || cur === 'SEK' || !(d instanceof Date)) return;
    todo.push({ row: FIRST_DATA_ROW + i, cur: cur, date: d });
    var nd = need[cur] || (need[cur] = { min: d, max: d });
    if (d < nd.min) nd.min = d;
    if (d > nd.max) nd.max = d;
  });
  if (!todo.length) { ui.alert('Všechny faktury v cizí měně už kurz mají.'); return; }

  // jeden dotaz na Riksbank za každou měnu
  var series = {};
  var problems = [];
  Object.keys(need).forEach(function (cur) {
    var from = new Date(need[cur].min.getTime() - 10 * 86400000);
    var url = 'https://api.riksbank.se/swea/v1/Observations/SEK' + cur + 'PMI/' +
      Utilities.formatDate(from, TZ, 'yyyy-MM-dd') + '/' + Utilities.formatDate(need[cur].max, TZ, 'yyyy-MM-dd');
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) { problems.push(cur + ': Riksbank odpověděla ' + res.getResponseCode()); return; }
    series[cur] = JSON.parse(res.getContentText());   // [{date:'2026-11-27', value:0.45869}, ...]
  });

  var done = 0;
  todo.forEach(function (t) {
    var obs = series[t.cur];
    if (!obs) return;
    var key = Utilities.formatDate(t.date, TZ, 'yyyy-MM-dd');
    var best = null;
    obs.forEach(function (o) { if (o.date <= key) best = o; });
    if (!best) { problems.push('řádek ' + t.row + ': kurz ' + t.cur + ' k ' + key + ' nenalezen'); return; }
    sh.getRange(t.row, rateCol).setValue(best.value)
      .setNote('Riksbank ' + 'SEK' + t.cur + 'PMI, kurz z ' + best.date + ' (k datu vystavení ' + key + ')');
    done++;
  });

  ui.alert('Kurzy SEK', 'Doplněno ' + done + ' kurzů z Riksbank.' +
    (problems.length ? '\n\nNevyšlo:\n• ' + problems.join('\n• ') : '') +
    '\n\nU každého kurzu je v poznámce buňky, z kterého dne je.', ui.ButtonSet.OK);
}

/* ---------- přehled pro hlášení ---------- */

function reportOverview() {
  var ui = SpreadsheetApp.getUi();
  var now = new Date();
  var q = Math.floor(now.getMonth() / 3);           // předchozí čtvrtletí jako návrh
  var suggest = q === 0 ? (now.getFullYear() - 1) + ' Q4' : now.getFullYear() + ' Q' + q;
  var resp = ui.prompt('Podklady pro hlášení',
    'Zadej čtvrtletí (např. ' + suggest + ') nebo rok (např. ' + now.getFullYear() + ').', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var period = resp.getResponseText().trim().toUpperCase().replace(/\s+/g, ' ');
  if (!/^\d{4}( Q[1-4])?$/.test(period)) { ui.alert('Období zadej jako 2026 Q3 nebo 2026.'); return; }

  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName('Faktury');
  var idx = keyIndex_(sh);
  var data = sh.getRange(FIRST_DATA_ROW, 1, sh.getLastRow() - KEY_ROW, sh.getLastColumn()).getValues();

  var clients = {};
  var csh = ss.getSheetByName('Klienti');
  var cidx = keyIndex_(csh);
  csh.getRange(FIRST_DATA_ROW, 1, csh.getLastRow() - KEY_ROW, csh.getLastColumn()).getValues().forEach(function (r) {
    var c = rowObject_(r, cidx);
    if (c.client_id) clients[String(c.client_id).trim()] = c;
  });

  var ps = {};        // VAT nr → {name, invoices[], sek}
  var boxes = {};     // ruta → {sek, invoices[]}
  var vatSek = 0;
  var issues = [];
  var count = 0;

  data.forEach(function (r, i) {
    var o = rowObject_(r, idx);
    if (o.invoice_number === '' || String(o.status) === 'Dobropis') return;
    var qtr = String(o.quarter || '');
    if (!(qtr === period || (period.length === 4 && qtr.indexOf(period) === 0))) return;
    count++;
    var row = FIRST_DATA_ROW + i;
    var label = o.invoice_number + ' (řádek ' + row + ')';
    var cur = String(o.currency || '').trim();
    var rate = cur === 'SEK' ? 1 : Number(o.exchange_rate_sek);
    if (cur !== 'SEK' && !(rate > 0)) { issues.push(label + ': chybí kurz SEK – použij „Doplnit kurzy SEK“'); return; }
    var net = Math.round(Number(o.total_excl_vat || 0) * rate);
    var vat = Math.round(Number(o.vat_amount || 0) * rate);
    var regime = String(o.vat_regime || '').trim();
    var client = clients[String(o.client_id).trim()] || {};

    if (!REGIME_BOX[regime]) { issues.push(label + ', ' + (o.client_name || '') + ': chybí nebo nesedí režim DPH u klienta'); return; }
    var b = REGIME_BOX[regime].box;
    (boxes[b] = boxes[b] || { sek: 0, invoices: [] });
    boxes[b].sek += net;
    if (boxes[b].invoices.indexOf(String(o.invoice_number)) === -1) boxes[b].invoices.push(String(o.invoice_number));
    vatSek += vat;

    if (b === '39') {
      var vatNo = String(client.vat_number || '').replace(/\s/g, '').toUpperCase();
      if (!vatNo) { issues.push(label + ', ' + (o.client_name || '') + ': chybí DIČ / VAT číslo klienta (do souhrnného hlášení ho nejde zapsat)'); vatNo = '(chybí)'; }
      var p = ps[vatNo] || (ps[vatNo] = { name: o.client_name, invoices: [], sek: 0 });
      p.sek += net;
      if (p.invoices.indexOf(String(o.invoice_number)) === -1) p.invoices.push(String(o.invoice_number));
    }
  });

  // výstupní list (odvozený z knihy faktur)
  var name = 'Hlášení ' + period;
  var out = ss.getSheetByName(name);
  if (out) {
    var ok = ui.alert('List „' + name + '“ už existuje',
      'Přepsat ho novým výpočtem? Je to jen přehled spočítaný z knihy faktur, kniha se nemění.', ui.ButtonSet.YES_NO);
    if (ok !== ui.Button.YES) return;
    out.clear();
  } else {
    out = ss.insertSheet(name);
  }

  var rows = [];
  var styles = [];   // [řádek, typ]
  function add(cells, style) { rows.push(cells.concat(['', '', '', '']).slice(0, 4)); if (style) styles.push([rows.length, style]); }

  add(['Podklady pro hlášení – ' + period], 'title');
  add(['Vytvořeno ' + fmtDate_(new Date()) + ' z knihy faktur (' + count + ' řádků). Částky v SEK, zaokrouhlené na koruny, kurz Riksbank k datu vystavení. Před podáním zkontroluj.'], 'note');
  add(['']);
  add(['1. Periodisk sammanställning – tjänster till företag i andra EU-länder'], 'section');
  add(['Köparens VAT-nummer', 'Klient', 'Faktury', 'Tjänster (SEK)'], 'head');
  var psKeys = Object.keys(ps);
  if (!psKeys.length) add(['Žádný prodej služeb firmám v EU – periodisk sammanställning se nepodává.']);
  psKeys.forEach(function (k) { add([k, ps[k].name, ps[k].invoices.join(', '), ps[k].sek]); });
  if (period.length === 4) add(['Pozor: souhrnné hlášení se podává za každé čtvrtletí zvlášť. Pro podání vytvoř přehled po čtvrtletích.'], 'note');
  add(['']);
  add(['2. Momsdeklaration – rozdělení do rutor (orientačně)'], 'section');
  add(['Ruta', 'Popis', 'Faktury', 'Částka (SEK)'], 'head');
  ['05', '39', '40', '42'].forEach(function (b) {
    if (!boxes[b]) return;
    var text = Object.keys(REGIME_BOX).filter(function (k) { return REGIME_BOX[k].box === b; }).map(function (k) { return REGIME_BOX[k].text; })[0];
    add([b, text, boxes[b].invoices.join(', '), boxes[b].sek]);
  });
  if (vatSek) add(['10', 'Utgående moms 25 %', '', vatSek]);
  if (!Object.keys(boxes).length) add(['Žádné faktury s vyplněným režimem DPH.']);
  add(['']);
  add(['3. Co je potřeba vyřešit'], 'section');
  if (!issues.length) add(['Nic, všechny faktury v období mají kurz, režim DPH i VAT číslo.']);
  issues.forEach(function (t) { add(['• ' + t]); });

  out.getRange(1, 1, rows.length, 4).setValues(rows);
  var all = out.getRange(1, 1, rows.length, 4);
  all.setFontFamily('Montserrat').setFontSize(10).setVerticalAlignment('top');
  styles.forEach(function (s) {
    var r = out.getRange(s[0], 1, 1, 4);
    if (s[1] === 'title') r.setFontSize(13).setFontWeight('bold').setFontColor('#14554B');
    if (s[1] === 'section') r.setFontSize(11).setFontWeight('bold').setFontColor('#14554B');
    if (s[1] === 'head') r.setFontWeight('bold').setFontColor('#671A30')
      .setBorder(null, null, true, null, null, null, '#E7A833', SpreadsheetApp.BorderStyle.SOLID);
    if (s[1] === 'note') r.setFontSize(9).setFontStyle('italic').setFontColor('#777777');
  });
  out.getRange(1, 4, rows.length, 1).setNumberFormat('#,##0').setHorizontalAlignment('right');
  out.setColumnWidth(1, 230); out.setColumnWidth(2, 330); out.setColumnWidth(3, 170); out.setColumnWidth(4, 120);
  out.activate();
}
