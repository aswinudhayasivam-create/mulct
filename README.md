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

- **Model: `gemini-3.6-flash`.** Google's docs list it as stable and free tier. The newer `gemini-3.8-flash` rejects minimal thinking, and thinking could use up the 1,500 tokens the answer needs.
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

The model was replaced by a stub, because no key was available. **No live Gemini call and no real Vercel deployment has been tested.** The test files are not in the zip, because the brief fixes its contents.

The server tests check the function: reply parsing, the request it builds, retries, and refusals. Every one also checks that nothing is logged and the key never appears in a response.

```
✔ valid answer passes through, fences stripped (24.358645ms)
✔ request body: offer tags, temperature 0, 1500 tokens, key in header only (0.471291ms)
✔ retries once on 5xx, then succeeds (0.741518ms)
✔ retries once on timeout, then gives up (0.44515ms)
✔ no retry on 429 or 400 (0.570691ms)
✔ truncated JSON, missing key, wrong types and a blocked reply all give 502 unreadable (1.723148ms)
✔ missing model key gives no_key and never calls the model (0.142297ms)
✔ too short, too long and non-text bodies are refused before the model call (0.223046ms)
ℹ tests 8
ℹ suites 0
ℹ pass 8
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 92.388507
```

The page tests run the real page in Chromium at 390px and 1440px. They check what each line names. Contrast compares each text colour with every pixel behind it, and the figure shown is the lowest ratio found, then the smallest text size in px.

```
--- 390px
PASS short paste refused
PASS over the cap refused with reason
PASS sample loads, labelled, sends nothing
PASS button disabled and step named while loading
PASS sample verdict The offer says: “Registration: a non-refundable registration fee of ₹499 per team is due by 14 February 2027.”
PASS two bad quotes dropped and counted
PASS verified quote shown in the offer’s own case
PASS unmatched amount listed
PASS chip row In your text: 4 money amounts 2 dates 1 team size 1 age limit
PASS focus on verdict
PASS no horizontal scroll
PASS columns 1
PASS copy visible on touch, hidden until hover on desktop 1
PASS tap targets 44px or more 44
PASS contrast at least 4.5, text at least 14px ((9.68, 'COSTS MONEY'), 15)
PASS nothing in storage or cookies
PASS all dropped message
PASS error state
PASS retry works
PASS real function without a key
PASS paste gone on reload
PASS no console errors []
--- 1440px
PASS short paste refused
PASS over the cap refused with reason
PASS sample loads, labelled, sends nothing
PASS button disabled and step named while loading
PASS sample verdict The offer says: “Registration: a non-refundable registration fee of ₹499 per team is due by 14 February 2027.”
PASS two bad quotes dropped and counted
PASS verified quote shown in the offer’s own case
PASS unmatched amount listed
PASS chip row In your text: 4 money amounts 2 dates 1 team size 1 age limit
PASS focus on verdict
PASS no horizontal scroll
PASS columns 2
PASS copy visible on touch, hidden until hover on desktop 0
PASS tap targets 44px or more 44
PASS contrast at least 4.5, text at least 14px ((9.26, '0 / 20,000'), 15)
PASS nothing in storage or cookies
PASS all dropped message
PASS error state
PASS retry works
PASS real function without a key
PASS paste gone on reload
PASS no console errors []
--- logic
PASS verdict COSTS MONEY: Registration fee: Rs. 500/- Registration fee: Rs. 500/-
PASS verdict FREE: Entry is free for all students. Entry is free for all students.
PASS verdict FREE: There is no registration fee. There is no registration fee.
PASS verdict UNCLEAR: Feel free to email us. None
PASS verdict UNCLEAR: Risk-free learning. None
PASS verdict UNCLEAR: Free trial, then 499 INR a month. None
PASS verdict UNCLEAR: Paid internship, six months. None
PASS verdict UNCLEAR: Entry open to all winners 3 and hackers 18. None
PASS verdict UNCLEAR: A great course. None
PASS verdict COSTS MONEY: Free entry. Win ₹50,000. Free entry. Win ₹50,000.
PASS verdict UNCLEAR: No fees. Prize pool for the national finals held in the capital city next year: ₹50,000. None
PASS quote: line breaks and case ignored
PASS quote: changed word, punctuation, ellipsis and empty all rejected
PASS counts: overlaps merge [1, 1, 1, 2, 2]
PASS fallback without backdrop-filter is a solid card and readable ((9.63, '0 / 20,000'), 15)
failures: 0
```

## Three minute demo script

Have three real offers in a notes app, so each paste is one tap. Run all three beforehand and adjust the lines marked * to what the offers actually say.

| Time | Screen | Voice |
|---|---|---|
| 0:00 to 0:10 | A phone scrolling a wall of offer text. | "Mulct is an old word. It means to take money from someone by a levy, or by a trick. This reads the words that do it." |
| 0:10 to 0:20 | The app, top of page, honesty note visible. | "Paste any offer a student gets. It tells you what you pay now, what you pay later, what you must do to keep it, and the line that rules you out. Every line it shows is a quote from the offer." |
| 0:20 to 0:45 | Paste offer one, a hackathon with a registration fee. Press Read it. The chip row appears, then the verdict. | Read the verdict aloud, then the quoted fee. "It found that fee in their own words, not mine." |
| 0:45 to 1:10 | Scroll the four sections slowly, each quote visible. | One item per section, nothing more. |
| 1:10 to 1:35 | Offer two, an internship. Point at Pay later and What you must do to keep it. | * "This one pays nothing and asks for six months. Both are in the text, so both are quoted." |
| 1:35 to 2:00 | Offer three, a scholarship with an age or region limit. | Read the disqualifying line. * "This is the line that decides it. One sentence, page two, in the terms." |
| 2:00 to 2:25 | The dropped-claims line, then the "How this was checked" panel. | "Anything the model says that it cannot quote back is thrown away and counted. That count is on screen. It is the whole point." |
| 2:25 to 2:45 | The same page at 390px, one thumb. | "One page, one phone, no account, and Mulct stores nothing." |
| 2:45 to 3:00 | Back to the verdict line. | "It does not tell you whether an offer is good. It tells you what you are agreeing to, in the offer's own words. Mulct." |

The 2:25 line says "Mulct stores nothing" rather than "nothing stored", because Google may keep free-tier text.

Record the real app, never a mockup or a slide with invented results. No music. Do not cover the quotes with captions. One take per section is fine. Stay under 3:00.
