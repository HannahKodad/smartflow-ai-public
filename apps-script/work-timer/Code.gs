/**
 * Monitoring práce (stopky) – doplněk v postranním panelu Google Kalendáře (v prohlížeči).
 * Start/Stop zapíše skutečně odpracovaný čas jako událost do pracovního kalendáře.
 * Název události: [KÓD] Služba – činnost. Do činnosti nepiš osobní údaje klientů.
 * Nic nemaže. „Dnes v kalendáři“ upraví naplánovanou událost na skutečný čas.
 */

var WORK_CAL_ID = 'YOUR_WORK_CALENDAR_ID@group.calendar.google.com';
var TZ = 'Europe/Stockholm';
var WARN_HOURS = 4;

var PROJECTS = [
  // kód klienta + služba; uprav podle sebe
  { code: 'KL1', service: 'Koučování' },
  { code: 'KL1', service: 'Lektorování' },
  { code: 'KL2', service: 'Datová správa' },
  { code: 'INT', service: 'Interní práce' }
];

function getRun_() {
  var raw = PropertiesService.getUserProperties().getProperty('run');
  return raw ? JSON.parse(raw) : null;
}
function setRun_(run) {
  var p = PropertiesService.getUserProperties();
  if (run) p.setProperty('run', JSON.stringify(run)); else p.deleteProperty('run');
}

function onHome(e) { return buildHome_(); }

function buildHome_(note) {
  var card = CardService.newCardBuilder().setHeader(CardService.newCardHeader().setTitle('Monitoring práce'));
  var run = getRun_();
  var sec = CardService.newCardSection();
  if (note) sec.addWidget(CardService.newTextParagraph().setText('<i>' + note + '</i>'));

  if (run) {
    var mins = Math.round((Date.now() - run.start) / 60000);
    sec.setHeader('Právě běží');
    sec.addWidget(CardService.newDecoratedText()
      .setTopLabel(run.eventId ? 'Naplánovaná událost' : 'Projekt')
      .setText('<b>' + run.title + '</b>')
      .setBottomLabel('od ' + Utilities.formatDate(new Date(run.start), TZ, 'HH:mm') + ' · ' + fmtMins_(mins))
      .setWrapText(true));
    if (mins >= WARN_HOURS * 60) {
      sec.addWidget(CardService.newTextParagraph().setText('<font color="#B5878E"><b>Běží už přes ' + WARN_HOURS + ' h, nezapomněla jsi zastavit?</b></font>'));
    }
    if (!run.eventId) {
      sec.addWidget(CardService.newTextInput().setFieldName('activity').setTitle('Činnost (nepovinné)')
        .setHint('např. Stavba struktury Drive').setValue(run.activity || ''));
    }
    sec.addWidget(CardService.newTextButton().setText('Zastavit a zapsat')
      .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
      .setOnClickAction(CardService.newAction().setFunctionName('stop')));
  } else {
    sec.setHeader('Stopky neběží');
    sec.addWidget(CardService.newTextParagraph().setText('Klikni na projekt nebo na naplánovanou událost a stopky se spustí.'));
  }
  card.addSection(sec);

  var today = CardService.newCardSection().setHeader('Dnes v pracovním kalendáři');
  var cal = CalendarApp.getCalendarById(WORK_CAL_ID);
  var d0 = new Date(); d0.setHours(0, 0, 0, 0);
  var d1 = new Date(d0.getTime() + 86400000);
  var evs = cal ? cal.getEvents(d0, d1).filter(function (ev) { return !ev.isAllDayEvent(); }) : [];
  if (!evs.length) today.addWidget(CardService.newTextParagraph().setText('Na dnešek nic naplánováno.'));
  evs.forEach(function (ev) {
    var done = ev.getTag('stopky') === 'zapsano';
    var w = CardService.newDecoratedText()
      .setText(ev.getTitle())
      .setBottomLabel(Utilities.formatDate(ev.getStartTime(), TZ, 'HH:mm') + '–' + Utilities.formatDate(ev.getEndTime(), TZ, 'HH:mm') + (done ? ' · zapsáno ✓' : ''))
      .setWrapText(true);
    if (!done && !(run && run.eventId === ev.getId())) {
      w.setButton(CardService.newTextButton().setText('Začít')
        .setOnClickAction(CardService.newAction().setFunctionName('startEvent').setParameters({ id: ev.getId(), title: ev.getTitle() })));
    }
    today.addWidget(w);
  });
  card.addSection(today);

  var proj = CardService.newCardSection().setHeader('Projekty');
  var grid = CardService.newButtonSet();
  PROJECTS.forEach(function (p, i) {
    grid.addButton(CardService.newTextButton().setText('[' + p.code + '] ' + p.service)
      .setOnClickAction(CardService.newAction().setFunctionName('startProject').setParameters({ i: String(i) })));
  });
  proj.addWidget(grid);
  card.addSection(proj);

  return card.build();
}

function startProject(e) {
  var p = PROJECTS[Number(e.parameters.i)];
  var note = stopRunning_(e);
  setRun_({ title: '[' + p.code + '] ' + p.service, start: Date.now() });
  return refresh_((note ? note + ' ' : '') + 'Spuštěno: [' + p.code + '] ' + p.service + '.');
}

function startEvent(e) {
  var note = stopRunning_(e);
  setRun_({ title: e.parameters.title, start: Date.now(), eventId: e.parameters.id });
  return refresh_((note ? note + ' ' : '') + 'Spuštěno: ' + e.parameters.title + '.');
}

function stop(e) {
  var note = stopRunning_(e);
  return refresh_(note || 'Nic neběželo.');
}

function stopRunning_(e) {
  var run = getRun_();
  if (!run) return '';
  var end = new Date();
  var start = new Date(run.start);
  if (end - start < 60000) { setRun_(null); return 'Méně než minuta, nic se nezapsalo.'; }
  var cal = CalendarApp.getCalendarById(WORK_CAL_ID);
  var msg;
  if (run.eventId) {
    var ev = cal.getEventById(run.eventId);
    if (ev) {
      ev.setTime(start, end);
      ev.setTag('stopky', 'zapsano');
      msg = 'Upraveno na skutečný čas: ' + run.title + ' (' + fmtMins_(Math.round((end - start) / 60000)) + ').';
    } else {
      cal.createEvent(run.title, start, end).setTag('stopky', 'zapsano');
      msg = 'Událost nenalezena, zapsána nová: ' + run.title + '.';
    }
  } else {
    var act = e && e.formInput && e.formInput.activity ? String(e.formInput.activity).trim() : '';
    var title = run.title + (act ? ' – ' + act : '');
    cal.createEvent(title, start, end).setTag('stopky', 'zapsano');
    msg = 'Zapsáno: ' + title + ' (' + fmtMins_(Math.round((end - start) / 60000)) + ').';
  }
  setRun_(null);
  return msg;
}

function refresh_(note) {
  return CardService.newActionResponseBuilder()
    .setNavigation(CardService.newNavigation().updateCard(buildHome_(note)))
    .build();
}

function fmtMins_(m) {
  var h = Math.floor(m / 60), mm = m % 60;
  return h ? h + ' h ' + mm + ' min' : mm + ' min';
}
