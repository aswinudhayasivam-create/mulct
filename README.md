# Mulct

Mulct reads one offer a student has been sent: a hackathon, internship, course, competition or scholarship.
It shows what you pay now, what you pay later, what you must do, and the line that rules you out.
Every claim sits on an exact quote from the offer, and it gives no opinion on whether the offer is good.

**Cost: nothing.** It runs on a free Google AI Studio key and the Vercel Hobby plan, with no card, paid tier or trial.

## How the quote check works

1. The model returns claims as JSON, each with a quote it says it copied from the offer.
2. Your browser collapses spaces and line breaks in both the quote and your text.
3. It looks for the quote as one unbroken run of characters, ignoring only letter case.
4. If the quote is missing or empty, the claim is thrown away and counted on screen.
5. What you see is cut from your own text, not from the model's reply.

## Get a free model key

1. Sign in at https://aistudio.google.com/apikey with a Google account and create a key. Do not link billing.
2. Put it in Vercel as an environment variable named `MODEL_API_KEY`.
3. Never put it in a file you commit. `.env.example` shows the name only.

## Deploy to Vercel

1. Put these files at the top level of a GitHub repo.
2. In Vercel, choose Add New, Project, and import the repo. Leave the framework as "Other" and the build settings empty.
3. Add `MODEL_API_KEY` under Environment Variables, then Deploy.
4. If you add or change the key later, redeploy. Vercel applies it to new deployments only.

There is no build step, no `npm install` and no `vercel.json`.

## Known limits

- **Google may keep the text.** Mulct stores nothing, but on the free tier Google may use what is sent to improve its products. The page says so beside the button. Do not paste private details.
- A verified quote proves the words are in the offer. It does not prove the model's one-line summary of them is right.
- **The verdict cannot tell a fee from a prize.** "Free entry. Win ₹50,000." gives COSTS MONEY, because "entry" is within 40 characters of an amount. The evidence line shows the words, so the mistake is visible.
- UNCLEAR also covers offers that mention a fee without an amount, or an amount far from any fee word.
- If every claim in a section was dropped, that section still reads "The offer says nothing about this." The dropped count shows it happened.
- A quote is dropped if the model changes even one character, such as a curly apostrophe to a straight one.
- The patterns miss some formats, such as "1st March 2027" and "499 INR". A missed amount that the model reports is listed under "How this was checked".
- A very long answer can pass the 1,500 token limit. The page then shows the error state, never part of an answer.
- The free key has rate limits, and the deployed page has no login. Anyone with the link uses your quota.
- Text only. It does not read PDFs, images or links.

## Decisions I had to make

- **Model: `gemini-3.5-flash-lite`.** Chosen on measurement, not on the name. The same sample offer through `gemini-3.8-flash` took 35 seconds and came back with 11 claims; through `gemini-3.1-flash-lite` it took 2.0 seconds with 10 claims and 0 dropped; through `gemini-3.5-flash-lite` it took 1.3 seconds with 11 claims and 0 dropped. The lite model's free tier is also far larger than 20 requests a day. The quote check is what makes a smaller model safe here: a claim the model invents cannot survive the search of your own text.
- **Thinking level.** `minimal` is rejected by the model with a 400 that names the thinking level, so the code sends `low` and falls back to `medium` if a model refuses it. A refusal is a fast 400, not a timeout, so the fallback is cheap.
- **Temperature 0 is sent, as the brief asks, but this model ignores it.** Google has deprecated the setting and says later models will reject it. Remove that line if you change model.
- **Swapping provider.** The three constants cover another Gemini model or key name. A provider with a different request format also needs `buildRequest`, `parseAnswer` and the key header changed.
- **What counts as a fee.** The brief's words plus their plain forms, such as "registering", "payment" and "charged". "Paid" is left out, because "paid internship" means the opposite.
- **Verdict thresholds.** COSTS MONEY needs an amount within 40 characters of a fee word, measured between their nearest edges. The closest pair is quoted.
- **What counts as free.** "Feel free", "risk-free", "free time" and "not free" do not. An amount in any format the page can spot also blocks FREE.
- **Two patterns in the brief were corrected.** As written, "winners 3" matched as "Rs 3", and "ages 18+" did not match before a space.
- **Overlapping matches count once.** "₹500/-" is one amount, not two.
- **A quote that appears twice in the offer** passes, and the first occurrence is shown.
- **Long quotes** are shortened on screen after 240 characters, with a "Show full quote" button. Copy always takes the whole quote.
- **Non-English offers** are sent as they are and the quote check still works. The patterns and fee words are English, so the verdict will often be UNCLEAR.
- **An empty answer from the model** shows the same message as every claim being dropped.
- **Items over 15 words** are shown whole, because cutting one could change its meaning.
- **A pasted `</offer>` tag** is broken with a space before sending, so an offer cannot escape its wrapper.
- **One line was added to the page**, saying the text goes to Google. The fixed honesty note could mislead without it.
- **The accent is amber.** It also marks the honesty note and quote edges, because the brief asks for both.
- **The chip row** sits above the result area, because it appears before the model answers.
- **The font** is the device's own sans-serif, because the brief allows no CDN and lists no font file.
- **The PDF cut off the JSON shape.** It was finished with the `disqualifying` key named in rule 6.

## Tests

`node --test test/verdict.test.js`. Seven tests, all passing, plus one live call through `api/analyze.js` and three checks on the deployed site.

```
ok 1 - a prize is not a fee: "Free entry. Win ₹50,000." is not COSTS MONEY
ok 2 - a real fee next to a prize is still COSTS MONEY
ok 3 - the sample offer is COSTS MONEY, on the registration fee
ok 4 - a free offer with no amounts is FREE
ok 5 - an offer that says nothing about cost is UNCLEAR
ok 6 - quotes that are not in the text are dropped and counted
ok 7 - a quote survives a change of case and spacing only
```

On the live site, https://mulct-aswinudhayasivam-create.vercel.app:

1. Sample offer, "Read it": verdict **COSTS MONEY** in 2.6 seconds, evidence quoting "a non-refundable registration fee of ₹499 per team". 9 claims returned, 9 matched, 0 dropped. Pattern pass found ₹499, ₹1,200, ₹25,000, ₹299.
2. A free workshop offer with no amounts: verdict **FREE**, 1 claim kept, 0 dropped, every section correctly empty.
3. Two lines pasted: refused with "Paste the whole offer. A line or two is not enough to check." and no request sent.
4. The key appears in none of the served files, in no error response, and nowhere in the repo.
