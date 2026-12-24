// How js/hours.js reads the working hours, and what it allows. Run from the main folder:  node --test tests/*.check.js
const test = require('node:test'), assert = require('node:assert');
const { setNow } = require('./stand-in');
const H = require('../js/hours');

// Sunday … Saturday, e.g. "09:00-18:00 … - -" ("-" = closed), or null
const read = text => { const w = H.read(text); return w && w.map(day => day.map(r => H.hhmm(r[0]) + '-' + H.hhmm(r[1])).join('+') || '-').join(' '); };
const week = (t, fri = t, sat = t, thu = t) => [t, t, t, t, thu, fri, sat].join(' ');

const READABLE = [
  ['Saturday to Thursday', week('09:00-22:00', '-'), [
    'Sat-Thu 09:00-22:00', 'Sat–Thu, 9 AM – 10 PM', 'Saturday to Thursday from 9 am to 10 pm', 'Sat-Thu 9:00am-10:00pm', '9 AM - 10 PM, Friday closed',
    '9 a.m. - 10 p.m. (closed on Fridays)', 'Daily except Friday 9 AM - 10 PM', 'Closed on Friday. Sat-Thu 9 AM - 10 PM', 'Sat–Thu (Friday closed) 9 AM – 10 PM',
    'السبت–الخميس، 9 ص – 10 م', 'من السبت إلى الخميس من 9 صباحاً إلى 10 مساءً', 'من السبت للخميس ٩ ص - ١٠ م', 'السبت - الخميس 9ص-10م', 'يومياً ما عدا الجمعة 9 ص - 10 م',
    '9 ص - 10 م، الجمعة مغلق', 'من السبت إلى الخميس يومياً من 9 ص إلى 10 م', 'ہفتہ–جمعرات، صبح 9 – رات 10', 'ہفتہ سے جمعرات، صبح 9 بجے سے رات 10 بجے تک',
    'ہفتے سے جمعرات تک صبح ۹ سے رات ۱۰', 'صبح 9 – رات 10، جمعہ بند', 'جمعے کو بند، صبح 9 سے رات 10', 'جمعہ کے علاوہ روزانہ صبح 9 سے رات 10', 'جمعہ کی چھٹی، صبح 9 سے رات 10']],
  ['Sunday to Thursday', week('09:00-18:00', '-', '-'), [
    H.OWN.en, H.OWN.ar, H.OWN.ur, 'Sun – Thu · 9:00 AM – 6:00 PM', 'Sun-Thu 9-6', 'Sun-Thu 09:00-18:00', '9–6, Sun–Thu', 'Fri & Sat closed, 9-6', 'Sun-Thu 9-6, closed Fri & Sat',
    'الأحد – الخميس · 9 ص – 6 م', 'الجمعة والسبت إجازة، 9 صباحا - 6 مساء', 'اتوار سے جمعرات صبح 9 تا شام 6']],
  ['every day', week('10:00-23:00'), ['10 AM – 11 PM', 'Daily 10:00-23:00', '7 days a week 10am to 11pm', 'يومياً من 10 ص إلى 11 م', 'طوال أيام الأسبوع 10 ص - 11 م', 'روزانہ صبح 10 سے رات 11 بجے تک', 'جميع أيام الأسبوع من الساعة 10 صباحاً وحتى 11 مساءً']],
  ['day and night', week('00:00-00:00'), ['24/7', 'Open 24 hours', '24 ساعة', 'على مدار الساعة', '24 گھنٹے']],
  ['closed at midday', week('09:00-12:00+16:00-22:00', '16:00-22:00'), [
    'Sat-Thu 9am-12pm, 4-10pm; Fri 4-10pm', '09:00-12:00, 16:00-22:00, Friday 16:00-22:00', 'السبت-الخميس 9 ص - 12 م و 4 م - 10 م، الجمعة 4 م - 10 م', 'ہفتہ تا جمعرات صبح 9 تا دوپہر 12، شام 4 تا رات 10، جمعہ شام 4 تا رات 10']],
  ['other hours on one day', week('10:00-23:00', '16:00-23:00'), ['10 AM – 11 PM, Friday 4 PM – 11 PM', 'Daily 10 AM-11 PM, Friday 4 PM-11 PM', '10 ص – 11 م، الجمعة 4 م – 11 م', 'صبح 10 – رات 11، جمعہ شام 4 – رات 11']],
  ['short Thursday', week('08:00-17:00', '-', undefined, '08:00-13:00'), ['Sat-Wed 8 AM-5 PM, Thu 8 AM-1 PM, Friday off', 'السبت إلى الأربعاء ٨ص-٥م والخميس ٨ص-١م', 'ہفتہ تا بدھ صبح 8 تا شام 5، جمعرات صبح 8 تا دوپہر 1، جمعہ بند']],
  ['past midnight', week('16:00-02:00', '-'), ['Sat-Thu 4 PM - 2 AM', 'Sat-Thu 16:00-02:00', 'السبت - الخميس 4 م - 2 ص', 'ہفتہ تا جمعرات شام 4 تا رات 2']],
  ['until midnight', week('16:00-00:00'), ['4 PM - 12 AM', '4 pm to midnight', '4 PM - 12 PM', 'من 4 م إلى 12 منتصف الليل', 'شام 4 سے رات 12 بجے تک']]
];
for (const [name, expected, texts] of READABLE) test('reads: ' + name, () => { for (const t of texts) assert.strictEqual(read(t), expected, t); });

test('does not guess when a text is unclear', () => {
  for (const t of ['', null, undefined, 'by appointment', 'حسب الموعد', 'وقت لے کر آئیں', 'closed', 'Sat-Thu', 'السبت - الخميس', '9 AM', 'weekdays 9-5', 'Mon-Wed-Fri 9-5', // incomplete or unknown words
    '9-12', '10-2', '25:00-30:00', '10 am - 10 am', // more than one possible time, or none
    'Sat-Thu 9 AM - 9 PM, closed 1-4 PM', 'Sat-Thu 9-5, except public holidays', 'Friday only after 4', 'من بعد العصر إلى 11 م', 'السبت-الخميس 9 ص - 5 م ما عدا رمضان', 'ہفتے میں چھ دن صبح 9 سے شام 5', // conditions
    'Sat-Thu 9 AM-10 PM, Thu 9 AM-1 PM', 'Sat-Thu 9 AM-10 PM (24h)', 'Daily except Fri, Sat 9-5', 'Sun-Wed 9-5, Fri closed', '9 AM-10 PM, Sat-Thu, Friday 4 PM-10 PM', '9-5, Fri 16:00-22:00', // the parts do not fit together
    'Sat-Thu 9 AM-10 PM, 15% off', 'constructor']) assert.strictEqual(H.read(t), null, String(t));
});

test('check: day, time, past times and the next open time', () => {
  setNow('2026-12-24T15:30:00'); // a Thursday
  const shop = 'Sat-Thu 09:00-22:00', late = 'Sat-Thu 4 PM - 2 AM';
  const ok = (text, day, time) => { const r = H.check(text, day, time); return r.ok ? r.day + ' ' + r.time : `${r.why} -> ${r.next.day} ${r.next.time}`; };
  assert.strictEqual(ok(shop, 0, '17:00'), '0 17:00'); // still today
  assert.strictEqual(ok(shop, 0, '15:00'), 'time -> 2 11:00'); // already past, tomorrow is Friday
  assert.strictEqual(ok(shop, 1, '11:00'), 'closed -> 2 11:00');
  assert.strictEqual(ok(shop, 2, '9:00'), '2 09:00');
  assert.strictEqual(ok(shop, 2, '08:59'), 'time -> 2 11:00');
  assert.strictEqual(ok(shop, 2, '22:00'), 'time -> 2 11:00'); // closing time
  assert.strictEqual(ok(shop, 14, '21:59'), '14 21:59');
  assert.strictEqual(ok(late, 1, '01:30'), '1 01:30'); // Thursday's late shift
  assert.strictEqual(ok(late, 1, '02:00'), 'closed -> 2 16:00');
  assert.strictEqual(ok(late, 2, '01:30'), 'time -> 2 16:00'); // the night after the closed Friday
  assert.strictEqual(ok(late, 2), '2 16:00'); // no time given, 11:00 is outside the hours
  assert.deepStrictEqual(H.check('by appointment', 1, '11:00'), { ok: false, why: 'unknown' });
});
