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

/* ---------- The six fixes from the hostile review ---------- */

const { reconcile } = require('../app.js');

// 1. A zero amount is never a cost.
test('fix 1: "Cost: Rs 0 (Free Entry)" is not COSTS MONEY', () => {
  const t = 'Cost: \u20b90 (Free Entry). Register by 5 January 2027 to take part in the sprint.';
  assert.notStrictEqual(verdict(t).state, 'COSTS MONEY');
  assert.strictEqual(verdict(t).state, 'FREE');
});
test('fix 1: other zero formats are not a cost either', () => {
  for (const zero of ['Rs 0', '$0', '0/-', '\u20b90.00']) {
    const t = `Entry fee: ${zero}. The sprint runs on 5 January 2027 and is open to all students.`;
    assert.notStrictEqual(verdict(t).state, 'COSTS MONEY', zero);
  }
});

// 2. Money paid to the student is not a cost.
test('fix 2: "We pay you \u20b915,000 per month. No fees." is not a cost', () => {
  assert.notStrictEqual(verdict('We pay you \u20b915,000 per month. No fees.').state, 'COSTS MONEY');
});
test('fix 2: a paid internship with no fee is FREE', () => {
  assert.strictEqual(verdict('There is no registration fee. The internship pays a monthly amount of \u20b910,000.').state, 'FREE');
});
test('fix 2: a stipend is not a cost', () => {
  const t = 'Every selected student receives a stipend of \u20b98,000. No registration fee is charged.';
  assert.strictEqual(verdict(t).state, 'FREE');
});

// 3. Fee words are wider than registration and entry.
test('fix 3: "Tuition is \u20b945,000 for the bootcamp." is COSTS MONEY', () => {
  const v = verdict('Tuition is \u20b945,000 for the bootcamp.');
  assert.strictEqual(v.state, 'COSTS MONEY');
  assert.match(v.evidence, /45,000/);
});
test('fix 3: the wider fee words each count', () => {
  for (const w of ['Price', 'Admission', 'Processing', 'Certificate', 'Kit', 'Materials', 'Subscription', 'GST']) {
    const t = `${w} is \u20b91,500 for the programme and must be settled before day one of the event.`;
    assert.strictEqual(verdict(t).state, 'COSTS MONEY', w);
  }
});

// 4. "Free" only counts when it is about entry, and only with no amount near a fee word.
test('fix 4: "Free T-shirt for everyone. Registration charges apply." is not FREE', () => {
  assert.notStrictEqual(verdict('Free T-shirt for everyone. Registration charges apply.').state, 'FREE');
});
test('fix 4: a free gift does not make a paid event free', () => {
  const t = 'Free T-shirt for everyone who takes part. Entry fee of \u20b9300 applies to all teams.';
  assert.strictEqual(verdict(t).state, 'COSTS MONEY');
});

// 5. The verdict may not contradict the sections under it.
test('fix 5: a kept Pay now amount rules out FREE', () => {
  const kept = { pay_now: [{ item: 'Registration', quote: 'Registration costs \u20b9499 per team.' }], pay_later: [], must_do: [], disqualifying: [] };
  const v = reconcile({ state: 'FREE', evidence: 'Entry is free for all students.', reason: null }, kept);
  assert.strictEqual(v.state, 'UNCLEAR');
  assert.strictEqual(v.reason, 'sections');
  assert.match(v.evidence, /499/);
});
test('fix 5: a kept Pay now amount rules out a silent UNCLEAR too', () => {
  const kept = { pay_now: [{ item: 'Venue charge', quote: 'a venue charge of \u20b91,200' }], pay_later: [], must_do: [], disqualifying: [] };
  const v = reconcile({ state: 'UNCLEAR', evidence: null, reason: 'silent' }, kept);
  assert.strictEqual(v.state, 'UNCLEAR');
  assert.strictEqual(v.reason, 'sections');
  assert.match(v.evidence, /1,200/);
});
test('fix 5: COSTS MONEY is never downgraded', () => {
  const kept = { pay_now: [], pay_later: [], must_do: [], disqualifying: [] };
  assert.strictEqual(reconcile({ state: 'COSTS MONEY', evidence: 'x' }, kept).state, 'COSTS MONEY');
});
test('fix 5: a kept Pay now with only a zero amount does not rule out FREE', () => {
  const text = 'Cost: \u20b90 (Free Entry). Register by 5 January 2027 to take part in the sprint.';
  const kept = { pay_now: [{ item: 'Cost', quote: 'Cost: \u20b90 (Free Entry)' }], pay_later: [], must_do: [], disqualifying: [] };
  assert.strictEqual(reconcile(verdict(text, scan(text).money), kept).state, 'FREE');
});

// 6. An UNCLEAR verdict that has a price in it quotes the price.
test('fix 6: an amount that cannot be classified is quoted, not denied', () => {
  const t = 'The total budget is \u20b945,000 across all teams. Sessions run on 6 March 2027 in Mysuru.';
  const v = verdict(t);
  assert.strictEqual(v.state, 'UNCLEAR');
  assert.strictEqual(v.reason, 'amount');
  assert.match(v.evidence, /45,000/);
});

// Chips: team-size ranges and date ranges.
test('chips: a team-size range is counted', () => {
  assert.strictEqual(scan('Team Size: 2\u20134 Members. Apply by 1 February 2027.').team.length, 1);
  assert.strictEqual(scan('Teams of 2-4 students build a prototype.').team.length, 1);
});
test('chips: a date range is counted once', () => {
  assert.strictEqual(scan('The hackathon runs June 13 \u2013 14, 2026 in Bengaluru.').date.length, 1);
  assert.strictEqual(scan('The hackathon runs 13\u201314 June 2026 in Bengaluru.').date.length, 1);
});

// The four cases from the review, as one gate.
test('review case 1: "We pay you \u20b915,000 per month. No fees." is not a cost', () => {
  assert.notStrictEqual(verdict('We pay you \u20b915,000 per month. No fees.').state, 'COSTS MONEY');
});
test('review case 2: "no registration fee" plus a monthly amount is FREE', () => {
  assert.strictEqual(verdict('There is no registration fee. The internship pays a monthly amount of \u20b910,000.').state, 'FREE');
});
test('review case 3: "Tuition is \u20b945,000 for the bootcamp." is COSTS MONEY', () => {
  assert.strictEqual(verdict('Tuition is \u20b945,000 for the bootcamp.').state, 'COSTS MONEY');
});
test('review case 4: "Free T-shirt for everyone. Registration charges apply." is not free', () => {
  assert.notStrictEqual(verdict('Free T-shirt for everyone. Registration charges apply.').state, 'FREE');
});

// The residual contradiction: an UNCLEAR "says nothing about cost" verdict over a
// Pay now claim that does say charges apply.
test('fix 5b: a bare "registration charges apply" is named in the verdict', () => {
  const kept = { pay_now: [{ item: 'Registration charges', quote: 'Registration charges apply.' }], pay_later: [], must_do: [], disqualifying: [] };
  const v = reconcile({ state: 'UNCLEAR', evidence: null, reason: 'silent' }, kept);
  assert.strictEqual(v.state, 'UNCLEAR');
  assert.strictEqual(v.reason, 'sections-no-amount');
  assert.match(v.evidence, /Registration charges apply/);
});
test('fix 5b: a bare Pay now claim rules out FREE too', () => {
  const kept = { pay_now: [{ item: 'Deposit', quote: 'A deposit may be requested.' }], pay_later: [], must_do: [], disqualifying: [] };
  assert.strictEqual(reconcile({ state: 'FREE', evidence: 'Entry is free.' }, kept).state, 'UNCLEAR');
});
test('fix 5b: an empty Pay now leaves a silent verdict alone', () => {
  const kept = { pay_now: [], pay_later: [], must_do: [], disqualifying: [] };
  const v = reconcile({ state: 'UNCLEAR', evidence: null, reason: 'silent' }, kept);
  assert.strictEqual(v.reason, 'silent');
});
