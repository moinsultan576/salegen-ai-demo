/* Working hours — one rule for the page and for api/chat.js, so nothing is booked while the business is closed.
   read()  free text (EN / AR / UR) -> opening times for each weekday, or null when any part of it is unclear
   check() can this day and time be booked? If not: why, and the next time that can
   say()   the answer to the customer when it cannot */
(function () {
'use strict';
const OWN = { en: 'Sun–Thu, 9 AM – 6 PM', ar: 'الأحد–الخميس، 9 ص – 6 م', ur: 'اتوار–جمعرات، صبح 9 – شام 6' }; // the demo's own company

/* ---------------- reading the text ---------------- */
// One spelling for digits, dashes and letters that people type in different ways.
const norm = s => String(s == null ? '' : s).toLowerCase()
  .replace(/[\u0640\u064b-\u0655\u0670\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, d => d.charCodeAt(0) & 15)
  .replace(/[أإآٱ]/g, 'ا').replace(/[ةۃہۂھە]/g, 'ه').replace(/[ىیئ]/g, 'ي').replace(/ک/g, 'ك').replace(/[–—−‐‑]/g, '-');

const WORDS = new Map();
const words = (kind, value, list) => norm(list).split(' ').forEach(w => WORDS.set(w, [kind, value]));
['sunday sun الأحد اتوار', 'monday mon الاثنين پیر سوموار', 'tuesday tue tues الثلاثاء الثلاثا منگل', 'wednesday wed الأربعاء الأربعا بدھ',
  'thursday thu thur thurs الخميس جمعرات', 'friday fri الجمعة جمعے', 'saturday sat السبت ہفتہ ہفتے'].forEach((list, day) => words('day', day, list));
words('to', 0, '- to till until through إلى حتى وحتى لين لغاية ولغاية ل تا سے');
words('part', 'am', 'am morning ص صباحا صباح صبح فجرا');
words('part', 'pm', 'pm afternoon evening م مساء مساءا ظ ظهرا ظهر عصرا عصر شام دوپہر');
words('part', 'night', 'night ليلا ليل رات');
words('daily', 0, 'daily everyday every all يوميا كل جميع طوال طيلة روزانہ ہر');
words('allday', 0, 'allday مدار');
words('closed', 0, 'closed off holiday مغلق مغلقة مقفل عطلة إجازة بند چھٹی تعطیل ناغہ علاوہ');
words('except', 0, 'except عدا ماعدا إلا باستثناء سوائے');
words('end', 0, ', ، ; ؛ . · | / ( )');
words('skip', 0, ': & + and from at on open hr hour hours working work business time timing timings we are is the day days week ' +
  'من ومن يوم أيام الساعة ساعات العمل الدوام أوقات وقت مفتوح في ما على بعد الأسبوع بجے تک کے کی کا کو میں ہے ہیں اور کھلا کھلے کام دن روز');
const find = w => WORDS.get(w) || WORDS.get('ال' + w) || WORDS.get(w.replace(/^ال|s$/g, ''));
const ALLDAY = new RegExp('24\\s*(?:[/x]\\s*7|h(?:(?:ou)?rs?)?\\b|' + norm('ساعة|گھنٹے|گھنٹہ') + ')', 'g');
const DAILY = new RegExp('\\b7\\s*(?:days?(?: a week)?|' + norm('أيام|دن') + ')', 'g');

// Two clock times -> [from, to] in minutes; "to" is above 1440 when it is past midnight.
// "9–5" can be read in four ways: it only counts if exactly one of them is a plausible opening time.
function range(a, b, h24) {
  const hours = t => t.h > 24 || t.m > 59 || (t.part === 'am' && t.h > 12) ? [] : t.part === 'am' ? [t.h % 12]
    : t.part && t.h > 12 ? [t.h] : t.part === 'pm' ? [t.h % 12 + 12] : t.part === 'night' ? [t.h === 12 ? 0 : t.h < 6 ? t.h : t.h + 12]
    : h24 ? [t.h % 24] : [t.h % 12, t.h % 12 + 12];
  let all = [];
  hours(a).forEach(x => hours(b).forEach(y => {
    const from = x * 60 + a.m, midnight = b.part && y === 12 && x >= 12; // "4 PM – 12 PM" is meant as midnight
    let to = midnight ? 1440 + b.m : y * 60 + b.m;
    if (to <= from) to += 1440;
    if (from >= 300 && to - from < 1440) all.push([from, to]);
  }));
  const clear = (a.part && b.part) || [a.h, b.h].some(h => h > 12 || h === 0);
  if (!clear) all = all.filter(r => r[0] >= 360 && r[0] < 1260 && r[1] <= 1620 && r[1] - r[0] >= 120 && r[1] - r[0] < 1080);
  return all.length === 1 ? all[0] : null;
}

function read(text) {
  const s = norm(text).replace(ALLDAY, ' allday ').replace(DAILY, ' daily ')
    .replace(/(\d\s*)([ap])\.?\s?m\b\.?/g, '$1 $2m ').replace(/(?:12\s*)?(?:midnight|منتصف الليل)/g, ' 12 night ').replace(/(?:12\s*)?\bnoon\b/g, ' 12 pm ')
    .replace(/(^|[^\p{L}])و(?=ال|[\d\s])/gu, '$1 & ').replace(/(^|\s)لل(?=\p{L})/gu, '$1 - ال'); // Arabic "and" / "to" joined to the next word
  const list = [], re = /(\d{1,2})(?:[:.](\d\d))?|\p{L}+|\S/gu;
  let part = '';
  for (let m; (m = re.exec(s));) {
    const last = list[list.length - 1];
    if (m[1]) { list.push(['time', { h: +m[1], m: +(m[2] || 0), part }]); part = ''; continue; }
    const w = find(m[0]);
    if (!w) return null; // a word we do not know can change the meaning
    if (w[0] === 'part') { // "9 AM", or in Urdu before the number: "صبح 9"
      if (last && last[0] === 'time' && !last[1].part) last[1].part = w[1]; else if (part) return null; else part = w[1];
    } else if (w[0] !== 'skip') list.push(w);
  }
  if (part) return null;
  const h24 = list.some(x => x[0] === 'time' && !x[1].part && (x[1].h > 12 || x[1].h === 0));

  const open = [[], [], [], [], [], [], []], closed = new Set(); // times and closed days named in the text
  let general = [], days = [], fresh = []; // times without a day · days waiting for their times · days since the last comma
  let timed = false, daily = false, own = false, off = 0; // own: the next days have their own times · off: 1 = "closed" needs its days, 2 = has them
  for (let i = 0; i < list.length; i++) {
    const [kind, v] = list[i], next = list[i + 1] || [], end = next[0] === 'to' && list[i + 2] && list[i + 2][0] === kind ? list[i + 2][1] : null;
    if (kind === 'day') {
      const span = [v];
      if (end !== null) { for (let d = v; d !== end;) span.push(d = (d + 1) % 7); i += 2; }
      if (off) { span.forEach(d => closed.add(d)); off = 2; continue; }
      if (timed) { days = []; timed = false; }
      days = days.concat(span); fresh = fresh.concat(span);
    } else if (kind === 'time' || kind === 'allday') {
      const r = kind === 'allday' ? [0, 1440] : end && range(v, end, h24);
      if (!r || off === 1 || (off && (general.length || timed)) || (general.length && days.length && !own)) return null;
      if (kind === 'time') i += 2;
      if (days.length) { days.forEach(d => open[d].push(r)); timed = true; } else general.push(r);
      fresh = []; off = 0;
    } else if (kind === 'closed' && fresh.length) { // "Friday closed"
      fresh.forEach(d => closed.add(d)); days = days.filter(d => !fresh.includes(d)); fresh = [];
    } else if (kind === 'closed' || kind === 'except') { off = 1; fresh = []; // "closed Friday", "except Friday"
    } else if (kind === 'daily') { if (!days.length) daily = own = true;
    } else if (kind === 'end') {
      if (off === 1) return null;
      if (days.length && !timed) own = false; else if (general.length) own = true;
      off = 0; fresh = [];
    } else if (!i || !next[0] || next[0] === 'day' || list[i - 1][0] === 'time') return null; // a dash that joins nothing
  }
  if (off === 1) return null;
  if (days.length && !timed) { // days without a time are only clear in "9–5 Mon–Fri"
    if (!general.length || daily || open.some(r => r.length)) return null;
    days.forEach(d => { open[d] = general; }); general = [];
  }
  const week = open.map((r, d) => (closed.has(d) ? [] : r.length ? r : general)); // no day named = every day
  const twice = week.some(r => r.some((x, i) => i && x[0] < r[i - 1][1])); // two different times for the same day
  const gap = (daily || closed.size) && week.some((r, d) => !r.length && !closed.has(d)); // a day that is neither open nor closed
  return !twice && !gap && closed.size < 4 && week.some(r => r.length) ? week : null;
}

/* ---------------- day and time ---------------- */
const saudi = () => new Date(Date.now() + 3 * 3600 * 1000); // Saudi clock: read it with getUTC… (same as api/_lib/store.js)
const hhmm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

// day: 0 = today, 1 = tomorrow … · time: "HH:MM", or empty = 11:00 (the opening time if 11:00 is outside the hours)
function check(text, day, time) {
  const week = read(text), d = saudi(), now = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (!week) return { ok: false, why: 'unknown' };
  const at = n => week[(d.getUTCDay() + n + 7) % 7];
  const isOpen = (n, m) => (n > 0 || m > now) && (at(n).some(r => m >= r[0] && m < r[1]) || at(n - 1).some(r => m + 1440 < r[1])); // or last night's late shift
  const best = n => [660].concat(at(n).map(r => r[0])).find(m => isOpen(n, m));
  const want = time ? +time.split(':')[0] * 60 + +time.split(':')[1] : best(day);
  if (want !== undefined && isOpen(day, want)) return { ok: true, day, time: hhmm(want) };
  let n = day; while (best(n) === undefined) n++;
  return { ok: false, why: at(day).length ? 'time' : 'closed', day, time: time || '11:00', next: { day: n, time: hhmm(best(n)) } };
}

/* ---------------- answers ---------------- */
const TEXT = {
  en: { loc: 'en-GB', ap: ['AM', 'PM'], closed: 'Sorry, we are closed on {d} 🙏', time: 'Sorry, this time is not available: {d} 🙏', hours: 'Our working hours: {h}',
    next: '{n} is available. Shall I book it for you?', unknown: 'I have noted your request. It is not booked yet: our team has to confirm the day and time first.' },
  ar: { loc: 'ar-u-ca-gregory-nu-latn', ap: ['ص', 'م'], closed: 'نعتذر منك 🙏 نحن مغلقون يوم {d}.', time: 'نعتذر منك 🙏 هذا الموعد غير متاح: {d}', hours: 'أوقات الدوام: {h}',
    next: 'الموعد المتاح: {n}. هل أحجزه لك؟', unknown: 'سجّلت طلبك، لكنه غير محجوز بعد. يجب أن يؤكد فريقنا اليوم والوقت أولاً.' },
  ur: { loc: 'ur-u-ca-gregory-nu-latn', ap: ['صبح', 'شام'], closed: 'معذرت 🙏 {d} کو ہماری چھٹی ہے۔', time: 'معذرت 🙏 یہ وقت دستیاب نہیں ہے: {d}', hours: 'ہمارے اوقات: {h}',
    next: '{n} کا وقت دستیاب ہے۔ کیا میں یہ آپ کے لیے بک کر دوں؟', unknown: 'آپ کی درخواست نوٹ ہو گئی ہے، لیکن ابھی بکنگ نہیں ہوئی۔ پہلے ہماری ٹیم سے دن اور وقت کی تصدیق ضروری ہے۔' }
};
// "Saturday 26 December" in the customer's language
function dayName(lang, day) {
  const d = saudi(); d.setUTCDate(d.getUTCDate() + day);
  return d.toLocaleDateString((TEXT[lang] || TEXT.en).loc, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(/[,،]/g, '');
}
const put = (s, k, v) => s.split('{' + k + '}').join(v);
const when = (lang, x) => { const [h, m] = x.time.split(':'); return `${dayName(lang, x.day)} · ${h % 12 || 12}:${m}\u00a0${(TEXT[lang] || TEXT.en).ap[h < 12 ? 0 : 1]}`; }; // "11:00 AM" stays on one line
// x = open day and time: "Saturday 26 December · 11:00 AM is available. Shall I book it for you?"
const offer = (lang, x) => put((TEXT[lang] || TEXT.en).next, 'n', when(lang, x));
// r = result of check(), hours = the text the customer may see
function say(lang, r, hours) {
  const T = TEXT[lang] || TEXT.en;
  const why = r.why === 'unknown' ? T.unknown : put(T[r.why], 'd', r.why === 'closed' ? dayName(lang, r.day) : when(lang, r));
  return why + (hours ? '\n' + put(T.hours, 'h', hours) : '') + (r.next ? '\n\n' + offer(lang, r.next) : '');
}

const api = { OWN, read, check, say, offer, dayName, saudi, hhmm };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.SGHours = api;
})();
