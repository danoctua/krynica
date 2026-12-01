# Plan: word of the day, popular searches, weekly AI credits

Status: implemented and tested 2026-12-01 (not committed yet). Decisions confirmed by the owner:
10 AI breakdowns per week, UTC, top 5 over the last 7 days, interesting words from the official
dictionaries.

All three features add tables that the ETL never touches: `etl/load.py` swaps only
`sources, lemmas, wordforms, lemma_links, translations`, so the new tables survive dictionary
reloads like `ai_cache` does. One migration, `0002`, creates them.

A "day" and a "week" are UTC: the day changes at 00:00 UTC, the week on Monday at 00:00 UTC.

Visitors are identified by a salted hash of their IP address, never the address itself. IPv6
addresses are cut to their /64 prefix first, because many providers hand each home a whole /64
and a visitor could otherwise get a new identity per request.

---

## 1. Word of the day

**Pool** (about 2,800 words in the full data, so roughly 7 years without repeats): official nouns,
verbs, adjectives and adverbs of 4 to 12 letters that are in all three main official dictionaries
(ТСБМ, ТСБЛМ, СБМ-2012) and **unlike their Russian translation** (trigram similarity under 0.1
after folding shared spelling differences), so «каханне» (любовь) qualifies and «парытэт» (паритет)
does not. Adjectives formed from nouns (-овы, -скі, -чны…) are left out as dull. If the pool is used
up, any official word with a translation is picked.

**Picking**
- Table `word_of_day(day date primary key, key text, picked_at timestamptz)`.
- The first request of a day picks a random pool word not used in the last 365 days and inserts
  it with `ON CONFLICT DO NOTHING`, so every worker agrees on one word. History is kept.
- A row can be inserted by hand for a future date to choose a word for an occasion.
- If a reload removes today's word from the dictionaries, the endpoint replaces it.

**API**: `GET /api/word-of-day` returns `{day, result}`, where `result` is the same shape as one
entry of `be` in `/api/check` (headword with stress, part of speech, both statuses, gloss).
`Cache-Control` lasts until the next UTC midnight when `HTTP_CACHE_ENABLED` is on.

**Web**
- Home gets a «Слова дня» block under the search: the official headword (Alegreya), then, when the
  classical spelling differs, «(кл. …)» in smaller type; part of speech and Russian gloss below, and
  a link to `/w/<key>`. No status marks.
- The home page is server-rendered with this data (revalidated every 5 minutes when
  `CACHE_ENABLED` is on). If the API is down, the block is left out.
- Same in Telegram.

**Tests**: the same word for every call in a day; a new word the next day; no repeat within the
history window; replacement when the word disappears; concurrent first calls insert one row.

---

## 2. Popular searches

**What counts as a search.** The browser reports a search, not the API:
- `/api/check` runs on every pause in typing (and «ров», «рова», «ровар» are all words), on every
  filter change and retry, so counting there would mostly count prefixes.
- With caching on, most lookups are answered by the cache and never reach the API.
- Crawlers do not run JavaScript, so they are left out for free.

The web app reports a word once per tab when a result with at least one hit has been on screen for
1.5 s, or straight away when the visitor presses Enter, opens a result link or lands on a
`/w/<word>` page.

**API**
- `POST /api/hits {q}`: the server looks the word up again and records it only if it has a hit,
  under the **lemma** (so «роварамі» counts for «ровар»; a Russian word counts under its Russian
  lemma). Always answers 204, so it reveals nothing.
- Table `search_hits(day date, key text, lang text, visitor text, primary key (day, key, lang,
  visitor))`, inserted with `ON CONFLICT DO NOTHING`: one vote per visitor per word per day.
  `visitor` uses a weekly salt, so a visitor counts once per word in a week and weeks cannot be
  linked.
- At most 60 reports per visitor per hour (reusing the `ai_rate` counter table); more are ignored.
- `GET /api/popular`: the 5 lemmas with the most visitors in the last 7 days, each with at least
  3 different visitors, so one person cannot put a word on the list alone. Cached for 10 minutes.
- Table `hidden_words(key, lang)`, edited by hand with `psql`, removes words from the list
  (dictionaries include rude words, and a group could push one up).
- Rows older than 30 days are deleted on API startup, like old `ai_rate` counters.

**Web**: «Папулярнае за тыдзень» under the word of the day, a list like the current examples
(headword, «абодва правапісы» / афіцыйны / клясычны / па-руску). While fewer than 3 words qualify
(as at launch), the «Паспрабуйце» examples are shown instead.

**Privacy**: the about page says what is recorded (word, day, hashed address) and for how long.

**Tests**: prefixes are not counted; a form counts for its lemma; misses are not recorded; one
vote per visitor per day; the 3-visitor threshold; hidden words; the hourly cap; cleanup.

---

## 3. Weekly AI credits

**Rules**
- Each visitor gets 10 AI breakdowns a week (`AI_CREDITS_PER_WEEK=10`); unused ones do not carry
  over.
- Stored answers cost nothing: they make no Gemini call. `/api/check` already says when a word
  has one, so the button stays usable at zero credits for those words.
- A credit is spent only when Gemini answers: it is reserved before the call and returned if the
  call fails.
- The global daily cap (`AI_GLOBAL_PER_DAY=500`) stays, to limit the bill. The per-IP hourly limit
  (`AI_RATE_PER_IP_HOUR`) is gone; the setting is ignored if still present.
- A request that waited for another visitor's identical request gets the stored answer and its
  credit back.

**Data, ready for accounts later**
- Table `ai_credits(subject text, week date, used int, primary key (subject, week))`. `subject`
  is `ip:<hash>` now (weekly salt, so the hash is stable for the whole week) and will be
  `user:<id>` once people can sign up.
- Reserving is one atomic statement: `INSERT … ON CONFLICT DO UPDATE SET used = used + 1 WHERE
  used < :limit RETURNING used`. No row returned means no credits left.
- Donations later add a `credit_grants(subject, amount, reason, expires_at)` table; the balance
  becomes weekly allowance + grants − used. The free weekly part does not change.

**API**
- `GET /api/ai-credits` → `{enabled, limit, remaining, resets_at}`, `no-store`. `enabled` is false
  without a Gemini key, and the web app then shows no count.
- `/api/ai-analyze` adds `credits` to its answers. Out of credits → 429 `no_credits` with
  `resets_at`; the daily cap stays 429 `rate_limited`.

**Web**
- Next to «Разабраць з ШІ»: «Засталося 7 з 10 на гэтым тыдні».
- At zero, for a word without a stored answer: the button is disabled, with «Разборы на гэты
  тыдзень скончыліся. Новыя будуць у панядзелак.» For a word with a stored answer: «Гатовы
  разбор, у ліміт не лічыцца».
- The count is fetched once when a result first appears (cached for a minute in the browser), not
  on every keystroke, and updated from each AI answer.
- Telegram the same.

The about page lists what is stored and for how long (search records 30 days, credit counters
8 weeks, no IP addresses).

**Known limits until accounts exist**: people behind one address (mobile networks, offices,
dormitories) share one allowance, and a VPN gets a fresh one. If the API is ever put behind a
Cloudflare proxy, it must read the visitor's address from `CF-Connecting-IP`.

**Tests**: spending and the weekly reset; cached answers are free; refund on a Gemini failure;
concurrent requests never go below zero; IPv6 /64 grouping; the daily cap still applies.

---

## Done

- Migration `0002_home_and_credits`; services `home.py`, `credits.py`, `visitors.py`; endpoints in
  `app/api/home.py` and `app/api/ai.py`.
- Web: `components/Home.tsx`, hit reporting in `lib/hits.ts` and `Search.tsx`, credits in
  `AiPanel.tsx`, about page.
- Tests: 139 pytest (21 new), 8 unit, 61 end-to-end (`e2e/home.spec.ts` and credits in
  `e2e/ai.spec.ts`).
- Links the site offers on the home page (word of the day, popular list, examples) are not
  counted as searches, or the list would feed on itself. Links inside a result are counted.
- A credit is refunded if the AI request is cancelled before an answer is stored.
- Also fixed: on wide screens the home page's search box and filter were stretched tall.
