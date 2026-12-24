// Runs the real api/chat.js and the real page scripts in plain Node: no browser, no network, no AI key.
// The AI provider, the clock and the browser are stand-ins. Used by *.check.js.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..');

/* ---- clock: "now" is a fixed Saudi date and time ---- */
const RealDate = Date;
let now = RealDate.now();
global.Date = class extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(now); }
  static now() { return now; }
};
const setNow = saudiTime => { now = RealDate.parse(saudiTime + '+03:00'); };

/* ---- AI provider: answers whatever the test says ---- */
for (const k of Object.keys(process.env)) if (/_API_KEY$|^KV_|^UPSTASH_|^GREENAPI_|^CALLMEBOT_/.test(k)) delete process.env[k];
process.env.GROQ_API_KEY = 'stand-in';
const ai = { says: null, prompt: '', down: false }; // down = the AI service fails, the page then uses its built-in answers
global.fetch = async (url, opt) => {
  if (!String(url).startsWith('https://api.groq.com/')) throw new Error('unexpected request: ' + url);
  if (ai.down) return { ok: false, status: 500, text: async () => 'down' };
  ai.prompt = JSON.parse(opt.body).messages[0].content;
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(ai.says) } }] }) };
};

/* ---- service: one request to api/chat.js ---- */
const chat = require('../api/chat');
let visitor = 0;
async function service(body) {
  const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(j) { this.body = JSON.parse(JSON.stringify(j)); return this; } };
  await chat({ method: 'POST', headers: { 'x-forwarded-for': 'test-' + visitor++ }, body }, res);
  return res;
}

/* ---- page: loads the scripts of index.html and lets the test write as the customer ---- */
const scripts = [...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/<script src="([^"?]+)/g)]
  .map(m => new vm.Script(fs.readFileSync(path.join(root, m[1]), 'utf8'), { filename: m[1] }));
// live = answers come from api/chat.js; otherwise the page uses its built-in answers
function openPage({ chat: id = 'c1', lang = 'en', biz = null, live = false } = {}) {
  const data = new Map([['sg_lang', JSON.stringify(lang)], ['sg_user', JSON.stringify({ name: 'Test Visitor', email: 'test@example.com' })]]);
  if (biz) data.set('sg_biz', JSON.stringify(biz));
  const el = () => ({ innerHTML: '', style: {}, dataset: {}, classList: { add() {}, remove() {} }, appendChild() {}, remove() {}, addEventListener() {}, focus() {} });
  const parts = { '#root': el(), '#modal': el(), '#toasts': el() }, on = {};
  const box = {
    Date: global.Date, Intl, console, AbortController, clearTimeout() {}, setInterval() {}, addEventListener() {}, scrollTo() {},
    setTimeout: (f, ms) => { if (ms < 5000) setImmediate(f); },
    location: { protocol: live ? 'https:' : 'file:', hash: '#/agent/chat/' + id, replace() {} }, history: { replaceState() {} },
    localStorage: { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k) },
    FormData: class { constructor(f) { this.f = f; } entries() { return Object.entries(this.f.fields); } },
    document: { documentElement: {}, body: { contains: () => true, appendChild() {} }, activeElement: null, querySelector: s => parts[s] || null, querySelectorAll: () => [], getElementById: () => null, createElement: el, addEventListener: (t, f) => { on[t] = f; } },
    fetch: async (url, opt) => { const r = await service(JSON.parse(opt.body)); return { ok: r.code === 200, status: r.code, json: async () => r.body }; }
  };
  box.window = box; vm.createContext(box);
  scripts.forEach(s => s.runInContext(box));
  const state = () => JSON.parse(data.get('sg_state')), convo = () => state().convos.find(c => c.id === id);
  const submit = (form, fields) => on.submit({ target: { dataset: { form }, fields }, preventDefault() {} });
  return {
    state, convo, submit,
    // sends a customer message, waits for the answer and returns its text
    async write(text) {
      const n = convo().msgs.filter(m => m.d === 'out').length;
      submit('send', { m: text });
      for (let i = 0; i < 200; i++) { await new Promise(setImmediate); const out = convo().msgs.filter(m => m.d === 'out'); if (out.length > n) return out[n].text; }
      throw new Error('no answer to: ' + text);
    },
    // calendar entries made by the agent, as the visitor's calendar shows them: "Sat 2026-12-26 11:00"
    booked: () => state().meetings.filter(m => m.added).map(m => { const d = new RealDate(m.ts), p = n => String(n).padStart(2, '0');
      return `${'Sun Mon Tue Wed Thu Fri Sat'.split(' ')[d.getDay()]} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; })
  };
}

module.exports = { setNow, ai, service, openPage };
