// Bookings on every weekday, with the live answer (api/chat.js) and the built-in answer (js/app.js), for the visitor's business
// and for the demo's own company. No browser, network or key needed. Run from the main folder:  node --test tests/*.check.js
process.env.TZ = 'Asia/Riyadh';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { setNow, ai, service, openPage } = require('./stand-in');
const { offer } = require('../js/hours');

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
const PRICE = { en: 'How much is it?', ar: 'السلام عليكم، كم سعر الباقة؟', ur: 'اس کی قیمت کیا ہے؟' };
const OPEN = { // only a question, but with a word that the built-in answers take for a booking
  shop: { en: 'Are you open tomorrow?', ar: 'هل تفتحون بكرة؟', ur: 'کیا آپ کل کھلے ہیں؟' }, own: { en: 'Are you open tomorrow?', ar: 'هل عندكم وقت غداً؟', ur: 'کیا کل کال ہو سکتی ہے؟' }
};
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

for (const who of ['shop', 'own']) test(`${who}: a question books nothing and gets an offer; a yes books it, once`, () => everyDay(who, async ({ lang, live, next, date }) => {
  const p = page(who, lang, live), offered = offer(lang, { day: next - date, time: '11:00' });
  model('MODEL ANSWER', 1, '11:00'); // the real model answered a price question on 24 December and booked at the same time
  let answer = await p.write(PRICE[lang]);
  if (live) assert.strictEqual(answer, 'MODEL ANSWER\n\n' + offered); // the answer to the question stays
  else { assert.deepStrictEqual(p.booked(), []); answer = await p.write(OPEN[who][lang]); assert.ok(answer.endsWith(offered), answer); }
  assert.deepStrictEqual(p.booked(), [], 'a question is not a booking');
  model('MODEL ANSWER', next - date, '11:00');
  await p.write(YES[lang]);
  assert.deepStrictEqual(p.booked(), [entry(next, '11:00')]);
  answer = await p.write(live ? PRICE[lang] : OPEN[who][lang]); // the model books again with the next answer
  assert.ok(!answer.includes(offered), 'what is booked is not offered again: ' + answer);
  assert.deepStrictEqual(p.booked(), [entry(next, '11:00')], 'the same time only once');
  assert.strictEqual(p.convo().msgs.filter(m => m.k === 'sys_meet').length, 1);
}));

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
  if (live) assert.strictEqual(await page('shop', lang, live, hours[lang]).write(PRICE[lang]), 'MODEL ANSWER'); // a price question still gets its answer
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

test('the same time is booked once per chat; another time, another business and a person can still book', async () => {
  setNow('2026-12-28T10:00:00');
  for (const live of [true, false]) {
    const p = page('shop', 'en', live), eleven = 'Tue 2026-12-29 11:00';
    model('MODEL ANSWER', 1, '11:00');
    await p.write(ASK.shop.en); await p.write(ASK.shop.en);
    assert.deepStrictEqual(p.booked(), [eleven]);
    if (live) { model('MODEL ANSWER', 1, '16:00'); await p.write('And at 4 pm please'); assert.deepStrictEqual(p.booked(), [eleven, 'Tue 2026-12-29 16:00']); model('MODEL ANSWER', 1, '11:00'); }
    p.submit('biz', { ...shop('Sat-Thu 09:00-22:00'), name: 'Second shop' }); // the visitor switches to another business: the chat starts again
    await p.write(ASK.shop.en); await p.write(ASK.shop.en);
    assert.strictEqual(p.booked().filter(x => x === eleven).length, 2);
    p.submit('meet', { lead: 'lbiz', date: '2026-12-29', time: '11:00', title: 'Entered by hand' });
    assert.strictEqual(p.booked().filter(x => x === eleven).length, 3);
  }
});

test('service: a question alone never books, a wish or a yes does', async () => {
  setNow('2026-12-28T10:00:00');
  const says = async (...texts) => { model('MODEL ANSWER', 1, '11:00'); return (await service({ messages: texts.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content })), lang: 'en', biz: shop('Sat-Thu 09:00-22:00') })).body; };
  for (const text of ['what are your prices', 'ok how much is it?', 'Do you have a Facebook page?', 'How much per month?', 'price list please', 'كم سعر باقة 50 وردة', 'طيب كم السعر؟', 'وين موقعكم؟', 'كم سعر الغداء؟', 'الأسعار لو سمحت',
    'آپ کہاں واقع ہیں؟', 'کیا ڈیلیوری شامل ہے؟', 'کالج کی فیس کیا ہے؟', 'کیا آپ کا کلینک کھلا ہے؟', 'قیمت بتا دیں']) {
    const r = await says(text);
    assert.deepStrictEqual([r.action, r.meeting, r.offer], ['none', null, { day_offset: 1, time: '11:00' }], text);
  }
  for (const text of ['Can I come tomorrow at 5 pm?', 'Yes, how much is it?', 'Is Sunday possible?', 'Can we do 5:30?', 'Can I get a demo?', 'Perfect', 'ok', 'ممكن بكرة العصر؟', 'هل يمكن يوم الأحد الساعة 11؟', 'ايوه وكم السعر؟', 'هل ممكن اتصال؟', 'يناسبني',
    'کیا کل شام 5 بجے ہو سکتا ہے؟', 'کیا میں آ سکتا ہوں؟', 'جی ہاں، قیمت کیا ہے؟', 'ٹھیک ہے']) assert.strictEqual((await says(text)).action, 'book_meeting', text);
  assert.strictEqual((await says('Sunday at 11 please', 'Your name?', 'Where are you located?')).action, 'book_meeting', 'the wish came earlier in the chat');
});

test('the AI service fails right after an offer: the yes still books it', async () => {
  setNow('2026-12-24T19:15:00');
  for (const lang of LANGS) for (const text of [ASK.shop[lang], PRICE[lang]]) {
    const p = page('shop', lang, true);
    model('MODEL ANSWER', 1, '11:00');
    await p.write(text); // tomorrow is Friday: Saturday is offered
    ai.down = true;
    try { await p.write(YES[lang]); } finally { ai.down = false; }
    assert.deepStrictEqual(p.booked(), [entry(26, '11:00')], text);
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
  for (const p of [mine, own]) assert.match(p, /A question .* is not a booking/);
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

  setNow('2026-12-28T10:00:00'); // a Monday: a wrong booking for tomorrow would go through
  for (const text of ['I saw you on Facebook', 'عندي سؤال عن الغداء', 'مجھے ایک مشکل ہے']) for (const who of ['shop', 'own']) { // "book", "غدا" and "کل" inside other words
    const q = page(who, 'en', false); await q.write(text);
    assert.deepStrictEqual(q.booked(), [], text);
  }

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
