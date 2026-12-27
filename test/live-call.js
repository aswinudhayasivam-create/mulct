'use strict';
// One real call to the model through api/analyze.js. Run: set -a; . ./.env; node test/live-call.js
const stub = () => ({
  addEventListener() {}, setSelectionRange() {}, focus() {}, scrollIntoView() {},
  replaceChildren() {}, append() {}, textContent: '', value: '', hidden: false,
  scrollTop: 0, classList: { add() {}, remove() {} },
});
global.document = { getElementById: stub, createElement: stub, createElementNS: stub };

const { verdictFor, scan, checkQuotes, SAMPLE } = require('../app.js');
const handler = require('../api/analyze.js');

const res = {
  code: 0, body: null, headers: {},
  setHeader(k, v) { this.headers[k] = v; },
  status(c) { this.code = c; return this; },
  json(b) { this.body = b; return this; },
};

(async () => {
  const t0 = Date.now();
  await handler({ method: 'POST', body: { text: SAMPLE } }, res);
  const ms = Date.now() - t0;
  console.log('status', res.code, 'in', ms, 'ms');
  if (res.code !== 200) { console.log(JSON.stringify(res.body)); process.exit(1); }
  const text = SAMPLE.replace(/\s+/g, ' ').trim();
  const found = scan(text);
  console.log('verdict:', verdictFor(text, found.money).state, '|', verdictFor(text, found.money).evidence);
  const check = checkQuotes(res.body, text);
  console.log('returned', check.returned, 'kept', check.returned - check.dropped, 'dropped', check.dropped);
  for (const k of ['pay_now', 'pay_later', 'must_do', 'disqualifying']) {
    console.log('--', k, '(' + check.kept[k].length + ')');
    for (const it of check.kept[k]) console.log('   *', it.item, '||', it.quote);
  }
  console.log('raw keys:', Object.keys(res.body));
})();
