'use strict';
const test = require('node:test');
const assert = require('node:assert');

// app.js wires the page as it loads. A throwaway document lets node require it.
const stub = () => ({
  addEventListener() {}, setSelectionRange() {}, focus() {}, scrollIntoView() {},
  replaceChildren() {}, append() {}, textContent: '', value: '', hidden: false,
  scrollTop: 0, classList: { add() {}, remove() {} },
});
global.document = { getElementById: stub, createElement: stub, createElementNS: stub };

const { verdictFor, scan, checkQuotes, SAMPLE } = require('../app.js');
const verdict = (text) => verdictFor(text, scan(text).money);

test('a prize is not a fee: "Free entry. Win ₹50,000." is not COSTS MONEY', () => {
  const v = verdict('Free entry. Win \u20b950,000.');
  assert.notStrictEqual(v.state, 'COSTS MONEY');
  assert.strictEqual(v.state, 'FREE');
});

test('a real fee next to a prize is still COSTS MONEY', () => {
  const v = verdict('Entry fee of \u20b9200. The winner receives \u20b910,000.');
  assert.strictEqual(v.state, 'COSTS MONEY');
});

test('the sample offer is COSTS MONEY, on the registration fee', () => {
  const v = verdict(SAMPLE);
  assert.strictEqual(v.state, 'COSTS MONEY');
  assert.match(v.evidence, /499/);
});

test('a free offer with no amounts is FREE', () => {
  const v = verdict('This workshop is free to attend. No registration fee. Sessions run on 4 March 2027.');
  assert.strictEqual(v.state, 'FREE');
});

test('an offer that says nothing about cost is UNCLEAR', () => {
  assert.strictEqual(verdict('Teams of 2 to 4 build a prototype in 36 hours. Judging on 6 March 2027.').state, 'UNCLEAR');
});

test('quotes that are not in the text are dropped and counted', () => {
  const text = 'Registration costs \u20b9499 per team. Every member must join the group.';
  const answer = {
    pay_now: [{ item: 'Registration', quote: '\u20b9499 per team' }],
    pay_later: [{ item: 'Made up', quote: 'a final round fee of \u20b91,200' }],
    must_do: [{ item: 'Join the group', quote: 'must join the group' }],
    disqualifying: [{ item: 'Empty quote', quote: '' }],
  };
  const r = checkQuotes(answer, text);
  assert.strictEqual(r.returned, 4);
  assert.strictEqual(r.dropped, 2);
  assert.strictEqual(r.kept.pay_now.length, 1);
  assert.strictEqual(r.kept.must_do.length, 1);
});

test('a quote survives a change of case and spacing only', () => {
  const text = 'Registration costs \u20b9499 per team.';
  const r = checkQuotes({
    pay_now: [{ item: 'Fee', quote: 'REGISTRATION   COSTS \u20b9499' }],
    pay_later: [], must_do: [], disqualifying: [],
  }, text);
  assert.strictEqual(r.dropped, 0);
});
