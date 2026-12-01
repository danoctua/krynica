# Krynica: architecture design (draft for confirmation)

Status: **draft, nothing built yet.** Companion to [`SPEC.md`](SPEC.md). UI draft: https://claude.ai/artifact/TyHCBKj3hpQioxXkSQBdRH

This document records what the data sources actually contain (checked on 2026-11-30), the decisions that follow from that, and where the design departs from the spec. Section 1 is what needs your sign-off.

---

## 1. Decisions to confirm

| # | Decision | Why | Departs from spec? |
|---|---|---|---|
| D1 | **Official ✓ comes from GrammarDB**, not from parsing verbum dictionaries. A word is "official" if it has a form tagged `pravapis` containing `A2008`. | GrammarDB already tags every form with its orthography norm and its source dictionaries (`sbm2012`, `tsblm1996`, `tsbm1984`, `krapivabr2012`…). Parsing 70 MB of verbum HTML to get the same answer is wasted effort. | Partly: verbum stays a source, but only for glosses and ru→be. |
| D2 | **Classical ✓ comes from `375gnu/spell-be-tarask`** (Hunspell word list, classical orthography 2005, CC BY-SA 3.0). Shown to users as «Клясычны правапіс (слоўнік праверкі правапісу)». | verbum/slouniki has almost no classical sources (see §2.2), and GrammarDB has none (§2.1). This is the only open, complete classical list found. | **Yes.** The spec assumed verbum has Taraškievica dictionaries; it effectively doesn't. |
| D3 | **Official↔classical bridge = convert, then verify.** Each official lemma is run through `taraskevizer` (MIT); the pair is stored only if the converted spelling exists in the classical word list. | Deterministic and checkable. No hand-written с/сь, л/ль, ф/хв rules that drift. Gives "not in official, but classical as…" in both directions from one table. | Replaces the spec's hand-coded "orthography shifts". |
| D4 | The bridge step runs **Node/Bun inside the ETL** (one script, `etl/bridge/convert.mjs`), because `taraskevizer` is an npm/Rust package with no Python binding. | Only alternative is re-implementing the converter in Python. | **Yes:** the spec says Python ETL. Python still drives everything; Node is one subprocess. |
| D5 | **Russian→Belarusian comes from one verbum dictionary for v1** (`rbs10.html`, Руска-беларускі слоўнік, 10-е выд.). Classical equivalents are **derived**: official translation → bridge link (D3). They are not taken from a classical ru-be dictionary, because none is available. | Honest about provenance; UI marks derived classical equivalents. | Partly. |
| D6 | **Russian input is lemmatised with `pymorphy3`** («велосипеды» → «велосипед»). | Users type inflected Russian too; the spec only covered Belarusian lemmatisation. | Addition. |
| D7 | **Gemini model: `gemini-3.8-flash`**, set via the env setting `GEMINI_MODEL`. | Your choice (2026-11-30). | Yes: the spec said 2.5-flash. |
| D10 | **7-day HTTP caching everywhere** (API `Cache-Control`, `/w/[word]` data fetches, OG images), **switched off during development** by one flag per side: `HTTP_CACHE_ENABLED` on the backend and `CACHE_ENABLED` on the frontend, both default `false`. When off, everything is `no-store`. | Your choice (2026-11-30). | Spec had 7 days for OG only. |
| D8 | **AI alternatives are verified against the DB** before display, and each one carries `verified: true/false`. Unverified suggestions are shown greyed with "няма ў слоўніках". | Keeps the "fact aggregator, not a judge" promise even inside the AI panel. | Addition. |
| D9 | **Hosting** (changed 2026-12-01): web app, API and database on one VPS at `krynica.essentis.xyz`. GitHub Actions builds the images, the server only pulls them; proxied Cloudflare DNS connects over Full SSL to Caddy on ports 80/443 (`tls internal`), which sends `/api/*` and `/health` to the API. | One address (no CORS), no manual certificate to manage, nothing is built on the server. | The spec had the frontend on Vercel. |

### Resolved (2026-11-30)

1. **Interface text is in official orthography.** Data labels keep their own spelling: the filter and badge still say «Клясычны».
2. **Classical source wording:** badge «Клясычны», source line «Клясычны правапіс (слоўнік праверкі правапісу, 2005)».
3. **API address:** first `api.krynica.essentis.xyz`; since 2026-12-01 the web app's own address, under `/api` (D9).
4. **AI in link previews:** the OG image shows the origin tag only when an AI result is already cached. Link previews never call Gemini.

All decisions above are accepted. Implementation follows [`PLAN.md`](PLAN.md).

---

## 2. What the data sources actually contain

### 2.1 GrammarDB (`Belarus/GrammarDB`, CC BY-SA 4.0)

- The README warns that `master` contains unverified words; **use releases only**. The two newest tags (`v1.11`, `RELEASE-202611`) have no assets, so we pin **`RELEASE-202601.zip`** (51 MB).
- Layout checked: `A1/A2/C/E/I/M/N1/N2/N3/NP/P/R/S/V/W/Y/Z.xml`, plus `spellchecker/slovy-2008*.txt`. **248,453 paradigms, ~3.98 M forms.**
- Structure: `Paradigm(lemma, tag) → Variant(lemma, slouniki, pravapis) → Form(tag, type, slouniki)`. Stress is written `+` and the apostrophe `'`.
- `pravapis` values found: `A2008`, `A1957`, combinations of both (with inconsistent spacing, so parse by splitting on commas and trimming). The schema also defines `T1929` and `K2005` (classical), but **no form in the data uses them.** GrammarDB is official-only.
- Rules we apply:
  - **official ✓** when the variant's `pravapis` includes `A2008`;
  - `A1957`-only words are labelled "only in pre-2008 rules", not ✓;
  - forms with `type="nonstandard"` or a `regulation` flag (`mistake`, `undesirable`…) are indexed so lookups resolve, but they never produce a ✓. The card says "ненарматыўная форма слова X".
- The form-level `slouniki` attribute gives the official source list for free.

### 2.2 verbum/slouniki (no license file)

- The repo is **~15 GB** (mostly history). We **never clone it**; ETL fetches the specific files pinned to a commit SHA.
- Formats: HTML (`<strong class="hw">`), ABBYY DSL (`.dsl`), XDXF-like `.dict`.
- Spelling check across 22 dictionaries (sampled 1.5 MB each): only **`abs`** (English–Belarusian) is consistently classical. Everything else is official, including `rus-bel`; its apparent classical hits were entries running together.
- **Copyright:** no license, so we store only headword presence, part of speech, and a short gloss or equivalent (≤ 80 characters). Never examples or full articles. The source is always attributed.
- v1 parses only:
  - `rbs10.html` for ru→be;
  - `brs.dsl` for a short Russian gloss of Belarusian words.
  
  Further dictionaries (`tsblm2022` presence, `esbm`/`hsbm` as "historical", `bhn1971` as "dialect") can be added later as parsers in the same registry.

### 2.3 spell-be-tarask (`375gnu/spell-be-tarask`, CC BY-SA 3.0)

- File `wordlist`: **126,371 lines, ~1.16 M forms**, one paradigm per line, first item = lemma (`сьнег, сьнегам, сьнегу`). 804 lemmas appear on more than one line (homonyms).
- No stress, no part of speech, no glosses. Classical-only words are therefore shown **without a stress mark**. Some paradigms are incomplete (`сьнег` lacks `сьнезе`), so a missing form is not proof of absence. The card says "форма не знойдзена" rather than ✗ when the lemma exists but the form doesn't.
- Reflexive forms are folded into the base verb's line (`рабіць` includes `рабілася`).

### 2.4 Supporting tools

| Tool | Use | License |
|---|---|---|
| `taraskevizer` (npm) | official → classical conversion for the bridge (D3) | MIT |
| `pymorphy3` + `pymorphy3-dicts-ru` | Russian lemmatisation (D6) | MIT / CC BY-SA (OpenCorpora) |

Attribution for all sources appears on the About page. Our derived dataset is an adaptation of CC BY-SA material, so any published dump must also be CC BY-SA.

---

## 3. System overview

```mermaid
flowchart LR
  subgraph VPS["VPS · docker compose"]
    CADDY["Caddy (:80/:443)"]
    CADDY -- "/api, /health" --> API["FastAPI<br/>uvicorn × 2"]
    CADDY -- "everything else" --> FE["Next.js<br/>pages, /og images"]
    FE -- "SSR, OG" --> API
    API --> PG[("PostgreSQL 16<br/>pg_trgm")]
    ETL["ETL one-off<br/>python -m etl"] --> PG
  end
  USER((Browser / Telegram)) --> CF["Cloudflare (TLS)"] --> CADDY
  GHA["GitHub Actions"] -- "images" --> GHCR[("ghcr.io")]
  GHCR -- "pull" --> VPS
  API -- "uncached AI only" --> GEM["Gemini API"]
  SRC["Pinned sources<br/>GrammarDB release · spell-be-tarask · verbum files"] --> ETL
```

- Searches from the page go **straight from the browser to the API** (`NEXT_PUBLIC_API_URL`). This keeps per-IP rate limiting meaningful.
- SSR (`/w/[word]`) and OG rendering call the API server-side (`BACKEND_API_URL`).

---

## 4. Shared normalisation (`backend/app/core/normalize.py`)

The same module is imported by the API and the ETL; the ETL never re-implements it. `normalize(text) -> Key`:

1. Unicode NFC; trim; lowercase.
2. Combining stress marks removed (`́`, and `̀` as a stray). GrammarDB `+` is converted to `́` first.
3. Apostrophe variants `' ’ ʼ ` ´` → one canonical **U+0027**.
4. `у` + combining breve (`̆`) → `ў`.
5. Latin look-alikes mixed into Cyrillic words → Cyrillic (`i→і`, `a→а`, `e→е`, `o→о`, `c→с`, `p→р`, `x→х`, `y→у`). Typing a Latin `i` for `і` is very common. Pure-Latin input is rejected for now; Łacinka input is a later feature.
6. Allowed result: Cyrillic letters, `'`, `-`; 1–48 characters. Anything else gets HTTP 422.

`loose(key)` additionally maps `ё→е`; it is used only as a fallback via a functional index. Display text is always the source's original (with stress where the source has it).

Unit tests (pytest) cover apostrophes, stress, ў with breve, Latin look-alikes, and ё/е.

---

## 5. Database schema (PostgreSQL 16 + `pg_trgm`)

Managed by Alembic. Changes from the spec are marked **new**.

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- new: dictionary registry with the taxonomy
CREATE TABLE sources (
  id          text PRIMARY KEY,          -- 'grammardb', 'tarask2005', 'rbs10', 'brs', 'sbm2012', ...
  title       text NOT NULL,
  short       text NOT NULL,             -- 'СБМ-2012'
  category    text NOT NULL CHECK (category IN ('official','classical','ru_be','historical','dialect')),
  license     text,
  url         text
);

CREATE TABLE lemmas (
  id               bigserial PRIMARY KEY,
  lemma_display    text NOT NULL,        -- with stress if known
  lemma_normalized text NOT NULL,
  lang             text NOT NULL CHECK (lang IN ('be','ru')),
  pos              text,                 -- from GrammarDB tag; null for classical-only
  in_official      boolean NOT NULL DEFAULT false,   -- A2008
  official_legacy  boolean NOT NULL DEFAULT false,   -- new: A1957-only
  in_classical     boolean NOT NULL DEFAULT false,
  sources_json     jsonb NOT NULL DEFAULT '[]'       -- [{source:'sbm2012'}, {source:'brs', gloss:'снег'}]
);
CREATE INDEX lemmas_norm      ON lemmas (lemma_normalized, lang);
CREATE INDEX lemmas_norm_trgm ON lemmas USING gin (lemma_normalized gin_trgm_ops);
CREATE INDEX lemmas_loose     ON lemmas (translate(lemma_normalized, 'ё', 'е'), lang);

CREATE TABLE wordforms (
  form_normalized text   NOT NULL,
  lemma_id        bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
  standard        text   NOT NULL CHECK (standard IN ('official','classical','nonstandard')),  -- new
  tag             text,                                     -- grammatical tag (official only)
  PRIMARY KEY (form_normalized, lemma_id, standard)
);
CREATE INDEX wordforms_loose ON wordforms (translate(form_normalized, 'ё', 'е'));

-- new: official <-> classical bridge (D3)
CREATE TABLE lemma_links (
  official_lemma_id  bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
  classical_lemma_id bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
  method             text   NOT NULL DEFAULT 'taraskevizer',
  PRIMARY KEY (official_lemma_id, classical_lemma_id)
);
CREATE INDEX lemma_links_rev ON lemma_links (classical_lemma_id);

-- new: ru -> be equivalents (replaces translations inside sources_json)
CREATE TABLE translations (
  ru_lemma_id bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
  be_lemma_id bigint NOT NULL REFERENCES lemmas(id) ON DELETE CASCADE,
  source_id   text   NOT NULL REFERENCES sources(id),
  rank        smallint NOT NULL,           -- order in the article
  PRIMARY KEY (ru_lemma_id, be_lemma_id, source_id)
);

CREATE TABLE ai_cache (
  normalized_word text  NOT NULL,
  prompt_version  text  NOT NULL,
  model           text  NOT NULL,          -- new
  response_json   jsonb NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (normalized_word, prompt_version)
);

-- new: rate limiting shared across uvicorn workers
CREATE TABLE ai_rate (
  bucket  text NOT NULL,                   -- 'ip:<hash>:<yyyymmddhh>' or 'global:<yyyymmdd>'
  count   int  NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket)
);

-- new: dataset version for cache keys and ETags
CREATE TABLE dataset_meta (key text PRIMARY KEY, value text NOT NULL);
-- e.g. ('version','2026-12-01.grammardb-202601.tarask-<sha7>.verbum-<sha7>')
```

Expected size:
- ~330 k Belarusian lemmas (official and classical rows merge when the spelling is identical, e.g. «ровар» is one row with both flags);
- ~110 k Russian lemmas;
- ~5 M wordform rows.

Roughly 1–1.5 GB with indexes, comfortable on a 2–4 GB VPS.

---

## 6. ETL (`backend/etl`)

```
etl/
  sources.toml          # pinned: GrammarDB release tag, tarask commit SHA, verbum commit SHA + file list
  __main__.py           # uv run python -m etl [--sample] [--only grammardb,...]
  fetch.py              # download pinned files into ./data-cache (sha256 checked); never clones verbum
  parsers/
    grammardb.py        # streaming iterparse; splits pravapis on commas; maps +/'
    tarask_wordlist.py  # first item = lemma; homonym lines kept separate
    verbum_dsl.py       # ABBYY DSL (brs)
    verbum_html.py      # <strong class="hw"> articles (rbs10)
  bridge/
    convert.mjs         # reads official lemmas on stdin, writes JSONL {official, classical}
    run.py              # subprocess wrapper; keeps pairs whose classical form is in the word list
  taxonomy.py           # source id -> category, title, license
  load.py               # COPY into staging tables, then swap in one transaction
  fixtures/sample/      # ~200 words across all sources, committed, for tests and `--sample`
```

How it runs:

- **Idempotent and atomic.** It loads into `*_staging` tables, builds indexes there, then renames them in a single transaction. The API never sees a half-loaded state. `ai_cache` is never touched.
- **Bulk load** via `COPY` (asyncpg `copy_records_to_table`).
- **Commands:**
  - locally: `uv run python -m etl`;
  - in Docker: `docker compose run --rm etl` (the `etl` service uses the API image plus Node, behind a compose `profiles: ["etl"]`);
  - `--sample` loads only the fixtures, so the whole stack runs in seconds without downloading anything.
- **Dataset version** is written to `dataset_meta` at the end and used in ETags, `Cache-Control` and OG URLs.

---

## 7. API (`backend/app`)

### `GET /api/check?q=<word>&mode=all|official|classical`

1. `normalize(q)`; on invalid input return 422.
2. **Language hint**:
   - contains `і ў '` → Belarusian only;
   - contains `и щ ъ` → Russian only;
   - otherwise both (e.g. «дом»).
3. **Belarusian lookup**, stopping at the first step that finds something:
   1. exact lemma;
   2. wordform → lemma(s), with the note «форма слова X» (a nonstandard form gets «ненарматыўная форма»);
   3. the same two with the `ё/е` loose key.
4. **Bridge**: for each found lemma that is in only one standard, fetch the counterpart via `lemma_links` → «У афіцыйным правапісе: снег».
5. **Russian lookup** (when the hint allows): pymorphy3 normal forms → `translations` → Belarusian lemmas.
   - group **official**: translations as given;
   - group **classical**: each translation if `in_classical`, else its bridge counterpart, marked `derived: true`.
6. **Not found**: run trigram similarity (`%`, threshold 0.35, top 5) over lemmas and forms, ranked by similarity, then length difference → «Магчыма, вы мелі на ўвазе».
7. `mode` filters which standard's sources and suggestions are emphasised. It never hides the other badge: both ✓/✗ are always shown.
8. **Cached AI**: if `ai_cache` has an entry for this key, include `ai_cached: {likely_origin}` (used by the OG tag; never triggers a call).

Response headers (D10):
- with `HTTP_CACHE_ENABLED=true`: `Cache-Control: public, max-age=604800, stale-while-revalidate=86400`;
- with it `false` (dev default): `Cache-Control: no-store`;
- `ETag` = hash(dataset version + key + mode) in both cases.

```jsonc
{
  "query": "роварамі", "key": "роварамі", "dataset": "2026-12-01…",
  "be": [{
    "lemma": "ро́вар", "pos": "noun", "matched_form": "роварамі",
    "official": { "status": "yes", "sources": [{"id":"sbm2012","short":"СБМ-2012"}] },
    "classical": { "status": "yes", "sources": [{"id":"tarask2005","short":"Клясычны (2005)"}] },
    "bridge": null,
    "gloss": { "ru": "велосипед", "source": "brs" }
  }],
  "ru": null,
  "suggestions": [],
  "ai_cached": null
}
```

`status` is one of `yes` | `no` | `legacy` (A1957 only) | `nonstandard`.

### `POST /api/ai-analyze` `{ "q": "мейсца" }`

1. Normalise, then **re-run the deterministic lookup server-side**. Results supplied by the client are never trusted.
2. Look up `ai_cache(key, PROMPT_VERSION)`. On a hit, return it with `cached: true`.
3. Rate limit: per IP 20 uncached calls/hour and a global cap of N per day, both counted in `ai_rate` via an atomic upsert. On excess, return 429 with `Retry-After`.
4. **Single-flight**: `pg_advisory_xact_lock(hash(key))`, so concurrent requests for the same word make one Gemini call. After taking the lock, re-check the cache.
5. Call Gemini (`google-genai`) with `response_schema` = the spec's JSON schema and `temperature` 0.2. The grounding block lists the DB facts, closest matches and bridge results. The user word appears only inside a delimited data block. Timeout 20 s.
6. Validate with Pydantic. Look each `alternatives_*` entry up in the DB and attach `verified` (D8).
7. Store in `ai_cache` and return.

### `GET /health`

`SELECT 1` plus the dataset version. Returns 503 if the database is down.

### Cross-cutting

- **CORS** from `ALLOWED_ORIGINS`.
- **Client IP** taken from `X-Forwarded-For` only when the request comes from Caddy (uvicorn `--forwarded-allow-ips`); Caddy takes it from `CF-Connecting-IP` only when the request comes from Cloudflare IP ranges.
- **Logging**: structured JSON logs. Only an IP hash is stored, never the raw IP.

---

## 8. Frontend (`frontend`)

- **Next.js App Router** + TypeScript + Tailwind v4, with `@theme` tokens from the essentis palette:
  - `paper #1a1714`, `raised #231f1b`, `ink #ece4d7`, `muted #a89c8c`, `line #36302a`;
  - accent `rust #e08a5c`;
  - status colours: `yes #7EE0A6`, `no #3a1c19 / #ff9d8f`.
- **Fonts**: `next/font/google` for IBM Plex Sans and Alegreya (Cyrillic subsets). The OG route uses TTF copies committed in `frontend/assets/fonts` (Satori can't read woff2).
- **Routes**:
  - `/`: search;
  - `/w/[word]`: SSR result. Its fetches use `next: { revalidate: 604800 }` when `CACHE_ENABLED=true`, else `cache: 'no-store'` (D10);
  - `/about`: sources and licences.
- **Canonical URLs**: the `/w/[word]` route permanently redirects stress, apostrophe and case variants to `/w/<key>`.
- **Search UX**:
  - debounce 250 ms;
  - the browser fetches with `AbortController` through TanStack Query (dedupe and cache);
  - the URL updates to `/w/<key>` via `history.replaceState`, so the address bar is always shareable.
- **Motion** (`motion/react`, see the canvas note):
  - skeleton shown after 150 ms;
  - result reveal 220 ms with a 40 ms stagger;
  - ✓ draws in via `pathLength`;
  - segmented control slides via `layoutId`;
  - AI loader: messages appear at 2 s and 5 s;
  - `prefers-reduced-motion` reduces everything to crossfades.
- **Telegram Mini App** (`@telegram-apps/sdk-react`):
  - detects launch params;
  - maps `themeParams` → CSS variables;
  - hides our header and footer;
  - Share uses the native `MainButton` → `t.me/share/url`;
  - deep link `t.me/<bot>/app?startapp=<base64url(key)>` opens a word.
  
  No bot backend in v1: BotFather setup only.
- **OG images**:
  - `generateMetadata` points `og:image` to `/og/<key>?v=<dataset>&ai=<origin|0>`. Versioning the URL means a later AI result or dataset update produces a new image instead of being stuck behind the 7-day immutable cache.
  - The route handler uses `next/og` and sets `Cache-Control: public, max-age=604800, immutable` when `CACHE_ENABLED=true`, else `no-store`.

---

## 9. Deployment and operations

- **Images** (`.github/workflows`): tests on every push; once they pass on `main`, `krynica-api`, `krynica-etl` and `krynica-web` are pushed to GHCR, tagged with the commit. `latest` moves only when all three were built.
- **VPS** (2 vCPU / 4 GB, amd64). `deploy/compose.yaml` runs `db`, `migrate`, `api`, `web`, `caddy` and, on demand, `etl`. `make deploy` pulls and restarts; Caddy publishes ports 80 and 443 (`tls internal` for Cloudflare Full SSL).
- **Dockerfile**: multi-stage `ghcr.io/astral-sh/uv:python3.13-bookworm-slim` → `uv sync --frozen --no-dev` → slim runtime, non-root. The `etl` target adds Node 22 for D4.
- **Backups**: the ETL rebuilds the dictionary tables; `make backup` dumps what it cannot (AI answers, credits, words of the day, hidden words).
- **Data refresh**: bump pins in `sources.toml` → publish the images → `make load-data` → the dataset version changes → caches roll over.

---

## 10. Build order (after sign-off)

1. Monorepo scaffold, `normalize.py` with tests, Alembic schema, compose with db.
2. ETL with `--sample` fixtures end to end, then the real parsers: GrammarDB → tarask → bridge → rbs10/brs.
3. `/api/check` and `/health` with API tests against the sample dataset.
4. Frontend: search, card, `/w/[word]`, motion.
5. OG route and TMA.
6. `/api/ai-analyze` with cache, rate limit and verification.
7. README, `.env.example` files, deploy.
