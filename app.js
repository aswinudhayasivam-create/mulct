'use strict';

const MIN_CHARS = 80;
const MAX_CHARS = 20000;
const FEE_DISTANCE = 40;      // characters between an amount and a fee word
const FREE_NEAR = 80;         // an amount this close to a fee word makes "free" unsafe
const QUOTE_DISPLAY = 140;    // longer quotes are shortened on screen, never in the copy
const CLIENT_TIMEOUT = 60000; // the server gives up at 30 seconds

const SECTIONS = [
  ['pay_now', 'Pay now'],
  ['pay_later', 'Pay later'],
  ['must_do', 'What you must do to keep it'],
  ['disqualifying', 'The line that disqualifies you'],
];

/* ---------- Text handling ---------- */

function normalize(s) {
  return String(s).replace(/\s+/g, ' ').trim();
}

// Lowercase without ever changing the length, so positions still line up.
function fold(s) {
  return s.replace(/[^]/g, (c) => {
    const low = c.toLowerCase();
    return low.length === 1 ? low : c;
  });
}

// Returns the offer's own words for this quote, or null if they are not there.
function findQuote(quote, text) {
  const q = normalize(quote);
  if (!q) return null;
  const at = fold(text).indexOf(fold(q));
  return at === -1 ? null : text.slice(at, at + q.length);
}

/* ---------- The deterministic pass ---------- */

const PATTERNS = {
  money: [
    // The lookbehind stops "winners 3" and "hours 24" being read as "Rs 3" and "Rs 24".
    /(?:₹|(?<![A-Za-z])(?:Rs\.?|INR|USD)|\$|€|£)\s?\d[\d,]*(?:\.\d{1,2})?/gi,
    /\b\d[\d,]*\s?(?:rupees|dollars|euros|pounds)\b/gi,
    /\b\d[\d,]*\/-/g,
  ],
  date: [
    /\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/g,
    /\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}\b/gi,
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}\b/gi,
    // Ranges: "June 13 - 14, 2026" and "13-14 June 2026".
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}\s*[-\u2013\u2014]\s*\d{1,2},?\s+\d{4}\b/gi,
    /\b\d{1,2}\s*[-\u2013\u2014]\s*\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}\b/gi,
  ],
  percentage: [/\b\d+(?:\.\d+)?\s?%/g],
  team: [
    /\bteams?\s+of\s+\d+(?:\s*(?:-|\u2013|to)\s*\d+)?\b/gi,
    // "Team Size: 2-4 Members" and "2-4 members" are the same fact written two ways.
    /\bteams?\s*size\s*[:\-\u2013\u2014]?\s*\d+(?:\s*(?:-|\u2013|to)\s*\d+)?/gi,
    /\b\d+\s*(?:-|\u2013)\s*\d+\s*(?:members?|people|participants|students)\b/gi,
    /\bsolo\b/gi,
    /\bindividual entrants?\b/gi,
  ],
  age: [
    /\bages?\s+\d{1,2}\s*(?:\+|and\s+(?:up|over|above))/gi,
    /\bmust be (?:at least )?\d{1,2}\b/gi,
    /\b\d{1,2}\s+or\s+older\b/gi,
  ],
};

const CHIP_WORDS = [
  ['money', 'money amount', 'money amounts'],
  ['date', 'date', 'dates'],
  ['percentage', 'percentage', 'percentages'],
  ['team', 'team size', 'team sizes'],
  ['age', 'age limit', 'age limits'],
];

// All matches in order. Overlapping matches are one thing found twice, so they merge.
function findAll(patterns, text) {
  const hits = patterns
    .flatMap((re) => [...text.matchAll(re)])
    .map((m) => ({ start: m.index, end: m.index + m[0].length }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const h of hits) {
    const last = merged[merged.length - 1];
    if (last && h.start < last.end) last.end = Math.max(last.end, h.end);
    else merged.push(h);
  }
  return merged.map((h) => ({ ...h, text: text.slice(h.start, h.end) }));
}

function scan(text) {
  return Object.fromEntries(Object.entries(PATTERNS).map(([k, p]) => [k, findAll(p, text)]));
}

/* ---------- The verdict: computed here, never by the model ---------- */

function amountOf(s) {
  const n = s.match(/\d[\d,]*(?:\.\d+)?/);
  return n ? Number(n[0].replace(/,/g, '')) : null;
}

// Whether the string carries any amount at all, zero included.
function hasAnyAmount(s) {
  return findAll([...PATTERNS.money, LOOSE_MONEY], normalize(s)).length > 0;
}

// The first non-zero amount written in this string, or null.
function nonzeroAmount(s) {
  for (const hit of findAll([...PATTERNS.money, LOOSE_MONEY], normalize(s))) {
    if (amountOf(hit.text) !== 0) return hit.text;
  }
  return null;
}

const FEE_WORDS = /\b(?:regist(?:er(?:s|ed|ing)?|rations?)|entry|entries|submissions?|deposits?|memberships?|pay(?:s|ing|able|ments?)?|fees?|charge[sd]?|non-?\s?refundable|tuition|costs?|prices?|priced(?:\s+at)?|admissions?|applications?|processing|certificates?|kits?|materials?|subscriptions?|tax(?:es)?|gst)\b/gi;
// Money coming in to the student is not money going out. An amount closer to one of
// these than to a fee word is income, not a cost.
const INCOME_WORDS = /\bwe\s+pay\b|\byou(?:\s+will)?\s+(?:earn|receive|get\s+paid|are\s+paid|be\s+paid)\b|\bpaid\s+to\s+you\b|\bstipends?\b|\bsalar(?:y|ies)\b|\bhonorariums?\b|\bcash\s+prizes?\b|\bprizes?\b|\bwins?\b|\bwon\b|\bwinners?\b|\bawards?\b|\bawarded\b|\brewards?\b|\breimburs\w*\b|\brefund\w*\b|\bgift\s+cards?\b|\b(?:internship|company|employer|organis\w+|organiz\w+|sponsors?|hosts?|programme|program)\s+pays?\b/gi;
const FREE_WORDS = /(?<!\bfeel )(?<!\bnot )(?<!n['\u2019]t )(?<![\w-])free\b(?!\s+time\b)|\bno (?:[\w-]+ ){0,2}fees?\b|\bat no (?:extra |additional )?cost\b|\bno charge\b/gi;
// "Free" only counts when it is about entry, registration or taking part.
const FREE_ENTRY = /^\s*(?:entry|entries|registration|register|admission|to\s+(?:attend|participate|enter|join|register)|attendance|participation|access)\b/i;
// Amount formats the pattern pass misses, such as "499 INR" or "2 lakh".
const LOOSE_MONEY = /(?<![\w.,])\d[\d,]*(?:\.\d+)?\s?(?:INR|USD|EUR|GBP|Rs\b|\u20b9|\u20ac|\u00a3|k\b|lakhs?|crores?)/gi;

// The words that decided it, widened to the sentence they sit in. A cut never lands
// mid-phrase: it falls on a space and is marked with an ellipsis.
const EVIDENCE_WINDOW = 140;

function evidenceAround(text, start, end) {
  const before = text.slice(Math.max(0, start - EVIDENCE_WINDOW), start);
  const after = text.slice(end, end + EVIDENCE_WINDOW);
  const stop = [...before.matchAll(/[.!?](?=\s)\s/g)].pop();
  let left = stop ? before.slice(stop.index + stop[0].length) : before;
  let leftCut = false;
  if (!stop && start > EVIDENCE_WINDOW) {
    const space = left.indexOf(' ');
    if (space > 0) { left = left.slice(space + 1); leftCut = true; }
  }
  const close = after.match(/[.!?](?=\s|$)/);
  let right = close ? after.slice(0, close.index + 1) : after;
  let rightCut = false;
  if (!close && end + EVIDENCE_WINDOW < text.length) {
    const space = right.lastIndexOf(' ');
    right = space > 0 ? right.slice(0, space) : right;
    rightCut = true;
  }
  const core = text.slice(start - left.length, end + right.length).trim();
  return (leftCut ? '\u2026' : '') + core + (rightCut ? '\u2026' : '');
}

// The "free" lines that are actually about entry, not about a free T-shirt.
function freeMatches(text) {
  return [...text.matchAll(FREE_WORDS)].filter((m) => {
    if (!/^free\b/i.test(m[0])) return true; // "no ... fee", "no charge", "at no cost"
    return FREE_ENTRY.test(text.slice(m.index + m[0].length));
  });
}

// Returns { state, evidence, reason }. reason explains an UNCLEAR verdict:
// 'amount' (an amount is there but cannot be classified), 'sections' (the kept
// claims contradict a free reading), or 'silent' (the text says nothing about cost).
function verdictFor(text, money) {
  const spans = (re) => [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
  const gapTo = (m, list) => list.reduce((best, w) => Math.min(best, Math.max(w.start - m.end, m.start - w.end, 0)), Infinity);
  const fees = spans(FEE_WORDS);
  const income = spans(INCOME_WORDS);

  // A zero amount is never a cost. An amount at least as close to an income word as to
  // a fee word is money coming in, so it is not a cost either.
  const isIncome = (m) => income.length > 0 && gapTo(m, income) <= gapTo(m, fees);
  const costed = money.filter((m) => amountOf(m.text) !== 0 && !isIncome(m));

  let best = null;
  for (const m of costed) {
    for (const f of fees) {
      const gap = Math.max(f.start - m.end, m.start - f.end, 0);
      if (gap <= FEE_DISTANCE && (!best || gap < best.gap)) {
        best = { gap, start: Math.min(m.start, f.start), end: Math.max(m.end, f.end) };
      }
    }
  }
  if (best) return { state: 'COSTS MONEY', evidence: evidenceAround(text, best.start, best.end), reason: null };

  // A non-zero amount near a fee word cannot be waved away by the word "free".
  let near = null;
  for (const m of costed) {
    const gap = gapTo(m, fees);
    if (gap <= FREE_NEAR && (!near || gap < near.gap)) near = { gap, start: m.start, end: m.end };
  }
  if (near) return { state: 'UNCLEAR', reason: 'amount', evidence: evidenceAround(text, near.start, near.end) };

  const loose = findAll([LOOSE_MONEY], text)
    .filter((m) => amountOf(m.text) !== 0 && !isIncome(m))
    .filter((m) => gapTo(m, fees) <= FREE_NEAR)
    .sort((a, b) => gapTo(a, fees) - gapTo(b, fees));
  if (loose.length) {
    return { state: 'UNCLEAR', reason: 'amount', evidence: evidenceAround(text, loose[0].start, loose[0].end) };
  }

  const free = freeMatches(text)[0];
  if (free && !costed.length) {
    return { state: 'FREE', evidence: evidenceAround(text, free.index, free.index + free[0].length), reason: null };
  }
  if (costed.length) {
    const m = costed[0];
    return { state: 'UNCLEAR', reason: 'amount', evidence: evidenceAround(text, m.start, m.end) };
  }
  return { state: 'UNCLEAR', reason: 'silent', evidence: null };
}

// Fix 5: the verdict may not quietly contradict the sections under it. A kept Pay now
// claim carrying a non-zero amount rules out FREE, and is named in the verdict.
function reconcile(verdict, kept) {
  if (!verdict || verdict.state === 'COSTS MONEY') return verdict;
  const claims = (kept && kept.pay_now) || [];
  // A non-zero amount under Pay now rules out any free reading.
  const priced = claims.find((c) => nonzeroAmount(c.quote) || nonzeroAmount(c.item));
  if (priced) return { state: 'UNCLEAR', reason: 'sections', evidence: priced.quote };
  // A Pay now claim with no amount at all ("registration charges apply") still means
  // the page cannot say the offer is silent on cost. A zero amount ("Cost: 0") is not one.
  const bare = claims.find((c) => !hasAnyAmount(c.quote) && !hasAnyAmount(c.item));
  if (bare && (verdict.state === 'FREE' || verdict.reason === 'silent')) {
    return { state: 'UNCLEAR', reason: 'sections-no-amount', evidence: bare.quote };
  }
  return verdict;
}

/* ---------- The quote check ---------- */

function isAnswer(d) {
  return !!d && SECTIONS.every(([key]) => Array.isArray(d[key]) &&
    d[key].every((e) => e && typeof e.item === 'string' && typeof e.quote === 'string'));
}

function checkQuotes(answer, text) {
  const kept = {};
  let returned = 0;
  let dropped = 0;
  for (const [key] of SECTIONS) {
    kept[key] = [];
    for (const { item, quote } of answer[key]) {
      returned++;
      const words = findQuote(quote, text);
      if (words === null) dropped++;
      else kept[key].push({ item: normalize(item), quote: words });
    }
  }
  return { kept, returned, dropped };
}

// Amounts the model reported that the pattern pass did not find in the offer.
function unmatchedAmounts(answer, money) {
  const known = new Set(money.map((m) => amountOf(m.text)));
  const out = new Map();
  for (const [key] of SECTIONS) {
    for (const { item, quote } of answer[key]) {
      for (const s of [item, quote].map(normalize)) {
        for (const hit of findAll([...PATTERNS.money, LOOSE_MONEY], s)) {
          const n = amountOf(hit.text);
          if (!known.has(n) && !out.has(n)) out.set(n, hit.text);
        }
      }
    }
  }
  return [...out.values()];
}

/* ---------- Drawing. Everything goes in as text, never as HTML. ---------- */

const $ = (id) => document.getElementById(id);

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

const ICONS = {
  'COSTS MONEY': 'M2.5 6.5h19v11h-19zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6 12v.1M18 12v.1',
  'FREE': 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19M7.5 12.3l3 3 6-6.5',
  'UNCLEAR': 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19M9.3 9.3c.2-1.5 1.3-2.3 2.7-2.3 1.5 0 2.7.9 2.7 2.4 0 2-2.7 2.2-2.7 4.1M12 16.9v.1',
};

function icon(state) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const attrs = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[state]);
  svg.append(path);
  return svg;
}

function shorten(s) {
  const cut = s.slice(0, QUOTE_DISPLAY);
  return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : QUOTE_DISPLAY) + ' …';
}

function quoteBlock(quote) {
  const words = el('span', '', quote);
  const copy = el('button', 'quiet copy', 'Copy');
  copy.type = 'button';
  copy.setAttribute('aria-label', 'Copy quote');
  copy.addEventListener('click', async () => {
    // Some browsers never settle the clipboard promise, so it is raced against a timer.
    // The label changes either way, because a button that looks dead is worse than one that fails.
    const write = navigator.clipboard && navigator.clipboard.writeText
      ? navigator.clipboard.writeText(quote).then(() => 'ok', () => 'fail')
      : Promise.resolve('fail');
    const settled = await Promise.race([write, new Promise((r) => setTimeout(() => r('slow'), 600))]);
    if (settled !== 'ok') {
      words.textContent = quote;
      const selection = getSelection();
      if (selection) selection.selectAllChildren(words);
    }
    const done = settled === 'ok' ? 'Copied' : 'Selected';
    copy.textContent = done;
    copy.setAttribute('aria-label', done);
    copy.classList.add('done');
    setTimeout(() => {
      copy.textContent = 'Copy';
      copy.setAttribute('aria-label', 'Copy quote');
      copy.classList.remove('done');
    }, 1600);
  });
  const tools = el('div', 'quote-tools');
  if (quote.length > QUOTE_DISPLAY) {
    words.textContent = shorten(quote);
    const more = el('button', 'quiet', 'Show full quote');
    more.type = 'button';
    more.addEventListener('click', () => {
      words.textContent = quote;
      copy.focus();
      more.remove();
    });
    tools.append(more);
  }
  tools.append(copy);
  return el('blockquote', 'quote', words, tools);
}

function verdictCard({ state, evidence, reason }) {
  const word = el('h2', 'verdict-word', icon(state), state);
  let text;
  if ((state === 'COSTS MONEY' || state === 'FREE') && evidence) {
    text = 'The offer says: “' + evidence + '”';
  } else if (reason === 'sections' && evidence) {
    text = 'The offer says: “' + evidence + '”, which is an amount, so this cannot be called free.';
  } else if (reason === 'sections-no-amount' && evidence) {
    text = 'The offer says: “' + evidence + '” under Pay now, but gives no amount, so the cost is unclear.';
  } else if (reason === 'amount' && evidence) {
    text = 'The offer mentions “' + evidence + '” but does not say whether you pay it.';
  } else {
    text = 'The offer does not say whether it costs anything.';
  }
  const line = el('p', '', text);
  const card = el('div', 'glass verdict', word, line);
  card.id = 'verdict';
  card.tabIndex = -1;
  return card;
}

function sectionCard(title, items) {
  const card = el('section', 'glass', el('h2', '', title));
  if (!items.length) {
    card.append(el('p', 'none', 'The offer says nothing about this.'));
    return card;
  }
  card.append(el('ul', 'items', ...items.map(({ item, quote }) =>
    el('li', '', el('p', 'claim', item), quoteBlock(quote)))));
  return card;
}

function droppedLine(dropped, kept) {
  if (dropped === 1) return '1 claim was dropped: the offer does not contain the words it quoted.';
  if (dropped) return dropped + ' claims were dropped: the offer does not contain the words they quoted.';
  return kept ? '0 claims dropped. Every quote above appears word for word in your text. The labels are the model\u2019s own words.' : '0 claims dropped.';
}

function checkedPanel({ returned, dropped }, found, unmatched) {
  const kept = returned - dropped;
  const amounts = found.money.map((m) => m.text);
  const panel = el('section', 'glass checked', el('h2', '', 'How this was checked'),
    el('ol', '',
      el('li', '', 'Fixed patterns looked for amounts, dates, percentages, team sizes and age limits.'),
      el('li', '', 'The verdict came from those patterns, not from the model.'),
      el('li', '', `The model returned ${returned} ${returned === 1 ? 'claim' : 'claims'}, each with a quote.`),
      el('li', '', `Your browser searched your text for every quote. ${kept} matched and ${dropped} did not.`),
      el('li', '', 'The search ignores letter case and extra spaces. Nothing else may differ.')),
    el('h3', '', 'Amounts the pattern pass found'),
    el('p', '', amounts.length ? [...new Set(amounts)].join(', ') : 'None.'));
  if (unmatched.length) {
    panel.append(el('h3', '', 'Amounts to check yourself'),
      el('ul', '', ...unmatched.map((a) => el('li', '', a + ': reported by the model, not found by the pattern pass'))));
  }
  return panel;
}

function chipNodes(found) {
  const chips = CHIP_WORDS.filter(([k]) => found[k].length)
    .map(([k, one, many]) => el('span', 'chip', `${found[k].length} ${found[k].length === 1 ? one : many}`));
  return [el('span', '', 'In your text:'),
    ...(chips.length ? chips : [el('span', '', 'no amounts, dates, percentages, team sizes or age limits.')])];
}

// Before the answer: the chips sit under the button. After it: under the verdict.
function drawChips(found) {
  $('chips').replaceChildren(...chipNodes(found));
  $('chips').hidden = false;
}

function drawResult(text, found, answer) {
  const check = checkQuotes(answer, text);
  const kept = check.returned - check.dropped;
  const middle = kept
    ? el('div', 'sections', ...SECTIONS.map(([key, title]) => sectionCard(title, check.kept[key])))
    : el('p', 'glass', 'Nothing in this offer could be quoted back. The paste may be incomplete, or it may not be an offer.');
  $('chips').hidden = true;
  $('results').replaceChildren(
    verdictCard(reconcile(verdictFor(text, found.money), check.kept)),
    el('div', 'chips-row', ...chipNodes(found)),
    middle,
    el('p', 'dropped', droppedLine(check.dropped, kept)),
    checkedPanel(check, found, unmatchedAmounts(answer, found.money)));
  $('verdict').focus();
}

/* ---------- Running it ---------- */

let pasted = ''; // the only copy of the offer this page keeps

const SAMPLE = `BRACKENFIELD BUILD SPRINT 2027

Teams of 2-4 students build a working prototype in 36 hours.

Registration: a non-refundable registration fee of ₹499 per team is due by 14 February 2027. Every member must join our chat group and post about the event within 24 hours of registering.

Finals: ten shortlisted teams present in Mysuru on 6 March 2027. Each finalist team pays a venue charge of ₹1,200. Travel and accommodation are not covered.

Prizes: the winning team receives ₹25,000. Prizes not claimed within 7 days are forfeited. Every entrant gets one month of BuildPass, which then renews at ₹299 per month until cancelled.

Rules: attendance at every checkpoint is compulsory. By submitting, you let the organisers use your project in their promotion.

Eligibility: you must be 18 or older and in the final year of a full-time degree at a college in Karnataka. A team with even one member outside these limits is disqualified without a refund.`;

function setBusy(step) {
  $('read').disabled = !!step;
  $('loading').hidden = !step;
  $('loading').textContent = step || '';
}

function showError(message) {
  $('error-text').textContent = message;
  $('error').hidden = false;
}

const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));

async function read(raw) {
  const text = normalize(raw);
  const found = scan(text);
  $('error').hidden = true;
  $('results').replaceChildren();
  drawChips(found);
  setBusy('Reading the offer');
  $('loading').scrollIntoView({ block: 'nearest' });

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: raw }),
      signal: AbortSignal.timeout(CLIENT_TIMEOUT),
    });
    const data = await res.json();
    if (data && data.error === 'no_key') {
      showError('No model key is configured on the server.');
      return;
    }
    if (data && data.error === 'busy') {
      showError('The model is busy. Try again in a minute.');
      return;
    }
    if (!res.ok || !isAnswer(data)) throw new Error('no usable answer');
    setBusy('Checking quotes against your text');
    await nextPaint();
    drawResult(text, found, data);
  } catch {
    $('results').replaceChildren();
    showError('The model did not answer. Nothing was guessed.');
  } finally {
    setBusy('');
  }
}

function updateCount() {
  $('count').textContent = `${$('offer').value.length.toLocaleString('en-US')} / ${MAX_CHARS.toLocaleString('en-US')}`;
}

$('offer').addEventListener('input', () => {
  updateCount();
  $('message').textContent = '';
  $('sample-label').hidden = true;
});

$('sample').addEventListener('click', () => {
  $('offer').value = SAMPLE;
  $('offer').setSelectionRange(0, 0);
  $('offer').scrollTop = 0;
  updateCount();
  $('message').textContent = '';
  $('sample-label').hidden = false;
});

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  if ($('read').disabled) return;
  const value = $('offer').value;
  let problem = '';
  if (value.trim().length < MIN_CHARS) {
    problem = 'Paste the whole offer. A line or two is not enough to check.';
  } else if (value.length > MAX_CHARS) {
    problem = `This is ${value.length.toLocaleString('en-US')} characters. The limit is 20,000, so nothing was sent. Cut it down and try again.`;
  }
  $('message').textContent = problem;
  if (problem) {
    // A refused paste must not leave the last offer's result on screen.
    $('results').replaceChildren();
    $('chips').hidden = true;
    $('error').hidden = true;
    $('offer').focus();
    return;
  }
  pasted = value;
  read(pasted);
});

$('retry').addEventListener('click', () => {
  if (!$('read').disabled) read(pasted);
});

// Some browsers refill text boxes on reload. The paste should be gone.
$('offer').value = '';
updateCount();

// For the tests in test/. Never reached in a browser.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { verdictFor, reconcile, scan, findQuote, checkQuotes, normalize, SAMPLE, findAll, PATTERNS, freeMatches, nonzeroAmount };
}
