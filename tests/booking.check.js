// Bookings on every weekday, with the live answer (api/chat.js) and the built-in answer (js/app.js), for the visitor's business
// and for the demo's own company. No browser, network or key needed. Run from the main folder:  node --test tests/*.check.js
process.env.TZ = 'Asia/Riyadh';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { setNow, ai, service, openPage } = require('./stand-in');

const LANGS = ['en', 'ar', 'ur'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DATES = [24, 25, 26, 27, 28, 29, 30]; // December 2026: Thursday … Wednesday, so every weekday is "today" once
const wd = date => (date + 1) % 7; // 0 = Sunday
const entry = (date, time) => `${WD[wd(date)]} 2026-12-${date} ${time}`;
const NAMES = { // 25, 26 and 27 December as the customer reads them
  en: { 25: 'Friday 25 December', 26: 'Saturday 26 December', 27: 'Sunday 27 December' },
  ar: { 25: 'الجمعة 25 ديسمبر', 26: 'السبت 26 ديسمبر', 27: 'الأحد 27 ديسمبر' }, ur: { 25: 'جمعہ 25 دسمبر', 26: 'ہفتہ 26 دسمبر', 27: 'اتوار 27 دسمبر' }
};
const ASK = {
  shop: { en: 'Book an appointment tomorrow', ar: 'إيه، بكرة الصبح لو سمحت', ur: 'کل کی اپائنٹمنٹ بک کریں' },
  own: { en: 'Book a call tomorrow', ar: 'احجز مكالمة غداً', ur: 'کل کال بک کریں' }
};
const YES = { en: 'Yes please', ar: 'إيه تمام', ur: 'جی ہاں' };
const SAYS = {
  closed: { en: 'we are closed on ', ar: 'نحن مغلقون يوم ', ur: 'کو ہماری چھٹی ہے' }, time: { en: 'not available', ar: 'غير متاح', ur: 'دستیاب نہیں' },
  unknown: { en: 'not booked yet', ar: 'غير محجوز بعد', ur: 'ابھی بکنگ نہیں ہوئی' }
};
const REMINDER = /remind|تذكير|نذكرك|یاد ?دہانی|ریمائنڈر/i;
const WHO = { // closed days: 5 = Friday, 6 = Saturday
  shop: { closed: [5], hours: { en: 'Sat-Thu 09:00-22:00', ar: 'السبت–الخميس، 9 ص – 10 م', ur: 'ہفتہ–جمعرات، صبح 9 – رات 10' }, outside: '23:30' },
  own: { closed: [5, 6], outside: '20:00' }
};
const shop = hours => ({ name: 'Test shop', type: 'shop', city: 'Jeddah', services: 'Repair – SAR 80', hours, more: '' });
const page = (who, lang, live, hours) => openPage(who === 'own' ? { live } : { chat: 'cbiz', biz: shop(hours === undefined ? WHO.shop.hours[lang] : hours), live });
const nextOpen = (who, date) => { while (WHO[who].closed.includes(wd(date))) date++; return date; };
const model = (reply, day_offset, time) => { ai.says = { reply, action: 'book_meeting', meeting: { day_offset, time }, score_delta: 5 }; };

// Runs one case for today = each weekday, in the three languages, with the live and the built-in answer.
async function everyDay(who, run) {
  for (const date of DATES) for (const lang of LANGS) for (const live of [true, false]) {
    setNow(`2026-12-${date}T10:00:00`);
    try { await run({ date, lang, live, tomorrow: date + 1, next: nextOpen(who, date + 1), ask: ASK[who][lang] }); }
    catch (e) { e.message = `${who}, today ${WD[wd(date)]}, ${lang}, ${live ? 'live' : 'built-in'}: ${e.message}`; throw e; }
  }
}

for (const who of ['shop', 'own']) {
  test(`${who}: books tomorrow when open; when closed it says so and books the next open day after a yes`, () => everyDay(who, async ({ lang, live, tomorrow, next, ask, date }) => {
    const p = page(who, lang, live);
    model('MODEL ANSWER', 1, '11:00'); // what the real model proposed on Thursday, 24 December
    const answer = await p.write(ask);
    assert.doesNotMatch(answer, REMINDER);
    if (next === tomorrow) {
      assert.deepStrictEqual(p.booked(), [entry(tomorrow, '11:00')]);
      if (live) assert.strictEqual(answer, 'MODEL ANSWER'); else assert.match(answer, /✅/);
      return;
    }
    assert.deepStrictEqual(p.booked(), [], 'nothing may be booked on a closed day');
    for (const part of [SAYS.closed[lang], NAMES[lang][tomorrow], NAMES[lang][next]]) assert.ok(answer.includes(part), `"${part}" is missing in: ${answer}`);
    model('MODEL ANSWER', next - date, '11:00');
    await p.write(YES[lang]);
    assert.deepStrictEqual(p.booked(), [entry(next, '11:00')]);
  }));

  test(`${who}: never books outside the hours`, () => everyDay(who, async ({ lang, live, tomorrow, next, ask }) => {
    if (live) { // the customer wants a late time and the model accepts it
      const p = page(who, lang, live);
      model('MODEL ANSWER', 1, WHO[who].outside);
      const answer = await p.write(ask);
      assert.deepStrictEqual(p.booked(), []);
      assert.ok(answer.includes(SAYS[next === tomorrow ? 'time' : 'closed'][lang]), answer);
    } else { // the built-in answer takes 11:00, or the opening time: this shop opens at 4 PM, the own company at 9 AM
      const p = page(who, lang, live, { en: 'Sat-Thu 4 PM - 11 PM', ar: 'السبت - الخميس 4 م - 11 م', ur: 'ہفتہ تا جمعرات شام 4 تا رات 11' }[lang]);
      await p.write(ask);
      if (next !== tomorrow) await p.write(YES[lang]);
      assert.deepStrictEqual(p.booked(), [entry(next, who === 'shop' ? '16:00' : '11:00')]);
    }
  }));
}

for (const [name, hours] of [
  ['hours that cannot be read', { en: 'by appointment, not on holidays', ar: 'حسب الموعد', ur: 'پہلے وقت لیں' }],
  ['hours with an unclear part', { en: 'Sat-Thu 9 AM - 9 PM, closed at prayer times', ar: 'السبت - الخميس 9 ص - 9 م ما عدا أوقات الصلاة', ur: 'ہفتہ تا جمعرات صبح 9 تا رات 9، نماز کے وقت بند' }],
  ['no hours', { en: '', ar: '', ur: '' }]
]) test(`shop with ${name}: books nothing and says that it is not confirmed`, () => everyDay('shop', async ({ lang, live, ask }) => {
  const p = page('shop', lang, live, hours[lang]);
  model('MODEL ANSWER', 1, '11:00');
  const answer = await p.write(ask);
  assert.deepStrictEqual(p.booked(), []);
  assert.ok(answer.includes(SAYS.unknown[lang]), answer);
  assert.doesNotMatch(answer, REMINDER);
}));

test('Reel, Monday 28 December: Arabic answer, booked for the next day, chat saved with the contact', async () => {
  setNow('2026-12-28T13:00:00');
  for (const live of [true, false]) {
    const p = page('shop', 'en', live);
    model('تم الحجز بكرة الساعة 11 صباحًا ✅', 1, '11:00');
    const answer = await p.write('إيه، بكرة الصبح لو سمحت');
    assert.match(answer, /تم/);
    assert.deepStrictEqual(p.booked(), ['Tue 2026-12-29 11:00']);
    const { leads, meetings } = p.state(), contact = leads.find(l => l.id === 'lbiz');
    assert.strictEqual(contact.name, 'Test Visitor');
    assert.strictEqual(contact.stage, 'qualified');
    assert.strictEqual(meetings.find(m => m.added).lead, 'lbiz');
    assert.deepStrictEqual(p.convo().msgs.slice(-3).map(m => m.d), ['in', 'sys', 'out']);
  }
});

test('service: today stays today, past and impossible times are not booked', async () => {
  setNow('2026-12-24T15:30:00');
  const ask = async (day, time) => { model('MODEL ANSWER', day, time); return (await service({ messages: [{ role: 'user', content: 'Book it' }], lang: 'en', biz: shop('Sat-Thu 09:00-22:00') })).body; };
  assert.deepStrictEqual((await ask(0, '17:00')).meeting, { day_offset: 0, time: '17:00' }); // was moved to tomorrow before
  assert.deepStrictEqual((await ask(2, undefined)).meeting, { day_offset: 2, time: '11:00' });
  for (const [day, time] of [[0, '15:00'], [1, '11:00'], [undefined, undefined], [2, '22:00']]) {
    const r = await ask(day, time);
    assert.deepStrictEqual([r.action, r.meeting], ['none', null], `day ${day}, ${time}`);
    assert.notStrictEqual(r.reply, 'MODEL ANSWER');
  }
  ai.says = { reply: 'Here is your quotation', action: 'send_proposal', meeting: null, score_delta: 4 }; // other actions are untouched
  assert.deepStrictEqual((await service({ messages: [{ role: 'user', content: 'Quotation please' }], lang: 'en' })).body, { reply: 'Here is your quotation', action: 'send_proposal', meeting: null, score_delta: 4 });
});

test('service: the model gets the opening days and is told not to promise a reminder', async () => {
  setNow('2026-12-24T10:05:00');
  model('MODEL ANSWER', 2, '11:00');
  const prompt = async biz => { await service({ messages: [{ role: 'user', content: 'Hi' }], lang: 'ar', biz }); return ai.prompt; };
  const mine = await prompt(shop('السبت–الخميس، 9 ص – 10 م')), own = await prompt(null), unclear = await prompt(shop('by appointment'));
  for (const line of ['0 = Thursday 24 December (today, now 10:05): 09:00-22:00', '1 = Friday 25 December (tomorrow): CLOSED', '2 = Saturday 26 December: 09:00-22:00', 'No day given: day_offset 2']) assert.ok(mine.includes(line), line);
  for (const line of ['0 = Thursday 24 December (today, now 10:05): 09:00-18:00', '2 = Saturday 26 December: CLOSED', '3 = Sunday 27 December: 09:00-18:00', 'No day given: day_offset 3']) assert.ok(own.includes(line), line);
  assert.match(unclear, /never set action "book_meeting"/);
  for (const p of [mine, own, unclear]) assert.match(p, /Never promise a reminder/);
});

test('page: a visitor in another country gets the Saudi day', async () => {
  try {
    for (const [zone, live] of [['Asia/Karachi', true], ['Asia/Karachi', false], ['America/New_York', true], ['America/New_York', false]]) {
      process.env.TZ = zone;
      setNow(zone === 'Asia/Karachi' ? '2026-12-27T23:00:00' : '2026-12-28T02:00:00'); // Monday in Karachi, still Sunday in New York
      assert.strictEqual(new Date().getDay(), zone === 'Asia/Karachi' ? 1 : 0);
      const p = page('shop', 'en', live);
      model('MODEL ANSWER', 1, '11:00');
      await p.write(ASK.shop.en);
      assert.deepStrictEqual(p.booked(), [zone === 'Asia/Karachi' ? 'Mon 2026-12-28 11:00' : 'Tue 2026-12-29 11:00'], zone);
    }
  } finally { process.env.TZ = 'Asia/Riyadh'; }
});

test('built-in: only a plain yes to the last answer books the offer; the demo call is offered for an open day', async () => {
  setNow('2026-12-24T10:00:00');
  for (const reply of ['What are your prices?', 'ok what are your prices', 'Yes but tomorrow', 'yes, at 5 pm', 'No']) {
    const p = page('shop', 'en', false);
    await p.write(ASK.shop.en); await p.write(reply);
    assert.deepStrictEqual(p.booked(), [], reply);
  }
  const p = page('shop', 'en', false);
  await p.write(ASK.shop.en); await p.write('What are your prices?'); await p.write('Yes');
  assert.deepStrictEqual(p.booked(), [], 'the offer is no longer the last answer');

  const demo = { en: ['Can I get a demo?', 'Would tomorrow at'], ar: ['هل يمكنني الحصول على عرض تجريبي؟', 'هل يناسبك غداً الساعة'], ur: ['کیا مجھے ڈیمو مل سکتا ہے؟', 'کیا کل صبح'] };
  for (const lang of LANGS) {
    setNow('2026-12-24T10:00:00');
    assert.ok((await page('own', lang, false).write(demo[lang][0])).includes(NAMES[lang][27]));
    setNow('2026-12-28T10:00:00');
    assert.ok((await page('own', lang, false).write(demo[lang][0])).includes(demo[lang][1]));
  }
});

test('no built-in answer promises a reminder', () => {
  const window = {}; new Function('window', fs.readFileSync(path.join(__dirname, '../js/i18n.js'), 'utf8'))(window);
  for (const lang of LANGS) {
    const answers = Object.keys(window.I18N[lang]).filter(k => /^(r_|bz_|pzHi|m_a|sys_|propFile)/.test(k));
    assert.ok(answers.length > 20);
    for (const k of answers) assert.doesNotMatch(window.I18N[lang][k], REMINDER, `${lang} ${k}`);
  }
});
