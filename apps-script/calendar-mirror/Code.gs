/**
 * Automatizace kalendářů – jednou denně přepíše časy z odebíraných (např. iCloud) kalendářů
 * do zrcadlového Google kalendáře (např. „Rodina“).
 *
 * Do zrcadlového kalendáře se zapisuje jen čas a název „busy“, žádné podrobnosti.
 * Nic se nemaže: když zdrojová událost zmizí nebo se přesune, kopie dostane název „busy – ke kontrole“
 * a smaže ji uživatel sám (funkcí smazatKeKontrole).
 * ID odebíraných kalendářů najdeš v Google Kalendáři › Nastavení kalendáře › Integrovat kalendář.
 */

var MIRRORS = [
  {
    name: 'Rodina',
    id: '',   // ID zrcadlového kalendáře; prázdné = vyhledá se podle názvu, případně se založí
    summary: 'Časy z rodinných kalendářů (jen busy, bez podrobností).',
    sources: {
      // 'Název pro protokol': 'ID odebíraného kalendáře'
      'Rodina sdílený': 'YOUR_CALENDAR_ID_1@import.calendar.google.com',
      'Člen rodiny': 'YOUR_CALENDAR_ID_2@import.calendar.google.com'
    }
  }
  // Další zrcadlo přidáš jako další objekt { name, id, summary, sources }.
];

var TZ_MIRROR = 'Europe/Stockholm';
var TITLE = 'busy';
var TITLE_CHECK = 'busy – ke kontrole';
var DAYS_AHEAD = 180;
var RUN_HOUR = 5;   // denní běh kolem 5:00

/** Spusť jednou ručně: založí chybějící kalendáře, denní spouštěč a provede první porovnání. */
function setup() {
  var exists = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'syncAll'; });
  if (!exists) ScriptApp.newTrigger('syncAll').timeBased().everyDays(1).atHour(RUN_HOUR).create();
  syncAll();
}

function syncAll() {
  MIRRORS.forEach(syncMirror_);
}

function getTarget_(m) {
  var cal = m.id ? CalendarApp.getCalendarById(m.id) : null;
  if (!cal) {
    var byName = CalendarApp.getCalendarsByName(m.name);
    cal = byName.length ? byName[0] : CalendarApp.createCalendar(m.name, { summary: m.summary });
  }
  if (cal.getTimeZone() !== TZ_MIRROR) cal.setTimeZone(TZ_MIRROR);
  return cal;
}

function syncMirror_(m) {
  var target = getTarget_(m);
  var start = new Date(); start.setHours(0, 0, 0, 0);
  var end = new Date(start.getTime() + DAYS_AHEAD * 86400000);
  var log = [];

  var wanted = {};
  Object.keys(m.sources).forEach(function (name) {
    var cal = CalendarApp.getCalendarById(m.sources[name]);
    if (!cal) { log.push('Kalendář „' + name + '“ nenalezen.'); return; }
    var evs = cal.getEvents(start, end);
    log.push(name + ': ' + evs.length);
    evs.forEach(function (ev) {
      var allDay = ev.isAllDayEvent();
      var s = allDay ? ev.getAllDayStartDate() : ev.getStartTime();
      var e = allDay ? ev.getAllDayEndDate() : ev.getEndTime();
      wanted[ev.getId() + '|' + s.getTime()] = { allDay: allDay, start: s, end: e };
    });
  });

  var have = {};
  target.getEvents(start, end).forEach(function (ev) {
    var key = ev.getTag('src');
    if (key) have[key] = ev;
  });

  var created = 0, flagged = 0, updated = 0;
  Object.keys(wanted).forEach(function (key) {
    var w = wanted[key];
    var ev = have[key];
    if (!ev) {
      ev = w.allDay ? target.createAllDayEvent(TITLE, w.start, w.end) : target.createEvent(TITLE, w.start, w.end);
      ev.setTag('src', key);
      ev.removeAllReminders();
      created++;
      return;
    }
    var curEnd = w.allDay ? ev.getAllDayEndDate() : ev.getEndTime();
    if (curEnd.getTime() !== w.end.getTime()) {
      if (w.allDay) ev.setAllDayDates(w.start, w.end); else ev.setTime(w.start, w.end);
      updated++;
    }
    if (ev.getTitle() !== TITLE) ev.setTitle(TITLE);
  });

  Object.keys(have).forEach(function (key) {
    if (wanted[key]) return;
    var ev = have[key];
    if (ev.getTitle() !== TITLE_CHECK) { ev.setTitle(TITLE_CHECK); flagged++; }
  });

  console.log(m.name + ': nové ' + created + ', upravené ' + updated + ', ke kontrole ' + flagged + (log.length ? ' | ' + log.join(' ') : ''));
}

/**
 * Spouští jen uživatel ručně: smaže v prvním zrcadlovém kalendáři záznamy s názvem „busy – ke kontrole“,
 * které vytvořil tento skript. Nic jiného a v žádném jiném kalendáři nemaže.
 */
function smazatKeKontrole() {
  var target = getTarget_(MIRRORS[0]);
  var start = new Date(2020, 0, 1), end = new Date(2030, 0, 1);
  var n = 0;
  target.getEvents(start, end).forEach(function (ev) {
    if (ev.getTitle() === TITLE_CHECK && ev.getTag('src')) { ev.deleteEvent(); n++; }
  });
  console.log(MIRRORS[0].name + ': smazáno ' + n + ' záznamů „' + TITLE_CHECK + '“.');
}
