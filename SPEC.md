# Project Specification: Belarusian Word Verification Web App & Telegram Mini App

## 1. Role & Goal
Act as a Senior Full-Stack Engineer and Computational Linguist. Build a minimalist, fast, production-ready web application (also embeddable as a Telegram Mini App) for verifying Belarusian words and translating Russian words into Belarusian.

The app acts as a **deterministic fact aggregator**—not a subjective judge—for resolving language and orthography questions:
- **For Belarusian words:** Instantly show whether the word exists in **Official orthography** (*афіцыйны правапіс*) and/or **Classical orthography** (*клясычны правапіс* / Taraškievica), with source dictionary attributions.
- **For Russian words:** Show Belarusian translation equivalents grouped by Official and Classical standards.
- **For ambiguous/unlisted words (Optional AI Feature):** Provide an opt-in AI breakdown via Google AI Studio (Gemini API) to identify potential Polonisms, Russianisms, Ukrainianisms, or dialectisms, and suggest valid alternatives.
- **Sharing:** Every word has a clean shareable URL (`/w/[word]`) with a dynamically generated OpenGraph (OG) image preview showing its status in both orthographies.

---

## 2. Tech Stack & Hosting Strategy (Cost-Optimized Split Architecture)
Split the deployment into two parts to minimize hosting costs:
- **Backend + Database (Docker on a VPS / container host):**
  - **Backend API:** **Python 3.13 or 3.14** managed with **`uv`** (`pyproject.toml` + `uv.lock`), **FastAPI**, Uvicorn, **SQLAlchemy 2.0 (async)** with **`asyncpg`**.
  - **Database:** **PostgreSQL 16** (`postgres:16-alpine`) with the **`pg_trgm`** extension enabled for fast trigram/fuzzy search and typo tolerance.
  - **Containerization:** Multi-stage `Dockerfile` using `uv` (e.g., `ghcr.io/astral-sh/uv:python3.13-bookworm-slim` or `python3.14` equivalent) + `docker-compose.yml` running `db` (with a persistent volume and healthcheck) and `api` together.
  - **ETL Pipeline:** Python scripts sharing the exact same normalization module as the FastAPI backend (runnable via `uv run` locally or as a one-off Docker command) to parse, normalize, and bulk-load data into PostgreSQL.
  - **AI Layer (Optional):** Google GenAI SDK (`google-genai`) inside the backend using `gemini-2.5-flash` or `gemini-2.5-flash-lite` with Structured Outputs (JSON).
- **Frontend (Vercel Free/Hobby Tier):**
  - **Framework:** Next.js (App Router), TypeScript, Tailwind CSS.
  - **Telegram Mini App:** `@telegram-apps/sdk-react` (or official `telegram-web-app.js`), adapting automatically to Telegram theme variables (`--tg-theme-*`).
  - **OG Image Generation:** `next/og` (Satori) running on Vercel Edge/Serverless functions for fast PNG rendering without headless browsers.
  - **API Communication:** Next.js fetches data from the Dockerized backend via `BACKEND_API_URL` (server-side for SSR/OG routes) and `NEXT_PUBLIC_API_URL` (client-side search), with proper CORS configured on FastAPI.

---

## 3. Data Sources & Links
Use the following open-source repositories for the deterministic core:
1. **Dictionary Sources (Verbum):** `https://github.com/verbumby/slouniki`
   - Contains structured dictionary sources (including TSBLM, Russian-Belarusian, and classical/historical dictionaries).
2. **Grammatical Database (Lemmatization & Wordforms):** `https://github.com/Belarus/GrammarDB` (from `bnkorpus.info`)
   - Use this to map inflected Belarusian wordforms (e.g., *«роварамі»*, *«рабілі»*) to their base lemmas (*«ровар»*, *«рабіць»*).

*Note on Copyright:* Do not dump full copyrighted dictionary articles verbatim. Store and display **word status (present/absent)**, grammatical tags/part of speech, brief glosses/translations, and dictionary source attribution.

---

## 4. Architecture & Functional Requirements

### Phase 1: Offline ETL Pipeline (`/backend/etl`)
Create a repeatable Python pipeline (executed via `uv run`) that:
1. Clones or reads local snapshots of `verbumby/slouniki` and `Belarus/GrammarDB`.
2. **Normalizes Belarusian text** (shared utility used by both ETL and API):
   - Unify all apostrophe variants (`'`, `’`, `ʼ`, `` ` ``) into a single canonical character for indexing.
   - Strip stress marks (combining acute accents `́`) for search indexing while preserving the original accented form for display.
   - Support forgiving `ё`/`е` matching as a secondary fallback.
3. **Applies Source Taxonomy:** Tag each dictionary source explicitly into categories:
   - `official` (e.g., academic NAS dictionaries, TSBLM, SBM-2012)
   - `classical` (e.g., Taraškievica dictionaries, 1920s/1990s classical sources)
   - `ru_be` (Russian-to-Belarusian dictionaries, tagged by target standard where possible)
   - `historical` / `dialect`
4. **PostgreSQL Schema & Indexes:**
   - Enable `CREATE EXTENSION IF NOT EXISTS pg_trgm;`.
   - `lemmas`: `id`, `lemma_display`, `lemma_normalized`, `lang` (`be` | `ru`), `in_official` (bool), `in_classical` (bool), `sources_json` (`JSONB` list of dictionary IDs, brief tags/translations). Add B-tree index on `lemma_normalized` and GIN `gin_trgm_ops` index on `lemma_normalized` for fuzzy search.
   - `wordforms`: `form_normalized`, `lemma_id` (FK to `lemmas.id`, B-tree indexed on `form_normalized` for instant inflected lookup).
   - `ai_cache`: `normalized_word`, `prompt_version`, `response_json` (`JSONB`), `created_at` (Composite Primary Key: `(normalized_word, prompt_version)`).
   - Use fast bulk loading (e.g., `COPY` or batched upserts) in the ETL script.

### Phase 2: Dockerized FastAPI Backend (`/backend`)
1. **`GET /api/check?q=<query>&mode=<all|official|classical>`:**
   - Normalize the input query using the shared normalizer.
   - **Exact & Morphological Lookup:** Check `lemmas` for exact match; if not found, resolve via `wordforms` to find the parent `lemma_id` (and return a note like *"Form of: [lemma]"*).
   - **Russian Input Handling:** If the word is found in `ru_be` dictionaries, return Belarusian equivalents clearly grouped by Official vs. Classical standards.
   - **Fuzzy / Orthography-Bridge Fallback:** If not found in the selected mode, run a `pg_trgm` similarity query and check common Official↔Classical shifts (e.g., assimilation softness like *с/сь*, *л/ль*, *ф/хв*) to suggest: *"Not in Official, but exists in Classical as..."* or *"Did you mean...?"*.
   - Set appropriate `Cache-Control` headers on deterministic responses.
2. **`POST /api/ai-analyze` (Optional AI Layer):**
   - **Trigger:** Strictly on-demand when the user clicks "Analyze with AI" (never blocks the main deterministic search).
   - **Grounding:** Pass the deterministic DB lookup results into the Gemini system prompt (e.g., *"DB check: Not found in Official, not found in Classical. Closest matches: [X, Y]"*).
   - **Structured Output (JSON Schema):**
     ```json
     {
       "likely_origin": "belarusian | polonism | russianism | ukrainianism | dialectism | typo | unknown",
       "summary": "Brief, neutral 1-2 sentence explanation in Belarusian.",
       "alternatives_official": ["string"],
       "alternatives_classical": ["string"],
       "confidence": "high | medium | low"
     }
     ```
   - **Caching & Rate Limiting:** Always check `ai_cache` first. If cached, return immediately without calling Gemini. Save new responses to `ai_cache`. Add basic rate-limiting per IP for uncached AI calls.
3. **CORS & Healthcheck:** Configure CORS via `ALLOWED_ORIGINS` env var (for Vercel domain + localhost) and expose `GET /health` (checking DB connectivity).

### Phase 3: Minimalist Frontend & Telegram Mini App (`/frontend` — Vercel)
- **Design:** Clean, minimalist, dark-mode-first UI with high contrast and crisp typography (supporting Cyrillic and Belarusian characters properly).
- **Layout:**
  - Centered search input with instant debounce/submit.
  - Compact filter chips: `Усе` (All) | `Афіцыйны` (Official) | `Клясычны` (Classical).
  - **Word Passport Card:**
    - Word title (with stress mark if available).
    - Two clear status badges: `Афіцыйны: ✓ / ✗` and `Клясычны: ✓ / ✗`.
    - Compact list of matching dictionary sources and brief notes/translations.
    - "Share" button (copies `/w/[word]` URL or triggers native/Telegram share).
    - Secondary button: **"Разабраць з ШІ" (Analyze with AI)** — clearly separated as an optional extra feature.
- **Telegram Mini App (TMA) Support:**
  - Detect Telegram WebApp environment.
  - Bind CSS variables to `tg.themeParams` when inside Telegram.
  - Hide unnecessary web chrome (e.g., redundant headers/footers) when running inside TMA.

### Phase 4: Dynamic OpenGraph (OG) Previews (Vercel)
- Route: `/w/[word]` (SSR page fetching word status from the Dockerized backend).
- Dynamic Metadata (`generateMetadata`): Set `og:title`, `og:description`, and `og:image` pointing to `/w/[word]/opengraph-image`.
- Dynamic Image (`app/w/[word]/opengraph-image.tsx` using `next/og`):
  - Render a clean, high-contrast 1200×630 PNG card.
  - Display the searched word prominently in large typography.
  - Display two unmistakable status pills: `Афіцыйны правапіс: Ёсць / Няма` and `Клясычны правапіс: Ёсць / Няма`.
  - Include subtle branding at the bottom.
  - Set `Cache-Control: public, max-age=604800, immutable` so Vercel CDN caches generated images at zero repeat cost.

---

## 5. Execution Plan
Structure the repository cleanly as a monorepo (`/backend`, `/frontend`) and start by:
1. Setting up `/backend` with `pyproject.toml` (Python 3.13/3.14 + `uv`), `Dockerfile` (using `uv sync --frozen`), `docker-compose.yml` (FastAPI + PostgreSQL 16 with `pg_trgm`), async SQLAlchemy/Alembic schema, and the shared Belarusian normalization utility with `pytest` unit tests (apostrophes, stress marks, `ё`/`е`).
2. Building the modular `/backend/etl` parser for `verbumby/slouniki` and `Belarus/GrammarDB` (including a small mock/sample dataset so the full stack can be tested immediately).
3. Implementing `/api/check`, `/api/ai-analyze` (with `ai_cache`), and `/health` in FastAPI.
4. Building `/frontend` (Next.js App Router ready for Vercel) with the minimalist search UI, TMA integration, `/w/[word]`, and `/w/[word]/opengraph-image`.
5. Providing a `README.md` with `.env.example` files for both `/backend` (`GEMINI_API_KEY`, `DATABASE_URL`, `ALLOWED_ORIGINS`) and `/frontend` (`BACKEND_API_URL`, `NEXT_PUBLIC_API_URL`), plus exact `uv` / Docker commands to run the stack locally and deploy the frontend to Vercel.

---

## 6. Decisions (post-spec)
- **Domain:** `krynica.essentis.xyz` (initial).
- **Visual identity:** essentis "wool" dark palette (`paper #1a1714`, `paper-raised #231f1b`, `ink #ece4d7`, `muted #a89c8c`, `line #36302a`), with `rust #e08a5c` as the only accent (mark, links, focus ring, the AI action). Type: IBM Plex Sans for the interface, Alegreya for headwords only.
- **UI draft:** https://claude.ai/artifact/TyHCBKj3hpQioxXkSQBdRH
- **Gemini model:** `gemini-3.8-flash` (env `GEMINI_MODEL`).
- **Caching:** 7-day HTTP caching (API, SSR fetches, OG), disabled during development via `HTTP_CACHE_ENABLED` / `CACHE_ENABLED` (default `false`).
- **Interface orthography:** official.
- **Hosting (2026-12-01, replaces the split in section 2):** web app, API and database on one server, images built by GitHub Actions and pulled from GHCR; API under `https://krynica.essentis.xyz/api`.
- **Architecture and build plan:** see `ARCHITECTURE.md` (accepted) and `PLAN.md`.
