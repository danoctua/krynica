# Крыніца

Checks whether a Belarusian word exists in the official and the classical orthography, and
from which dictionaries that is known. Russian words get Belarusian equivalents. An opt-in
AI breakdown (Gemini) covers words the dictionaries do not settle. Works on the web and as a
Telegram Mini App; every word has a shareable `/w/<word>` address with a preview image.

- [SPEC.md](SPEC.md): what it does.
- [ARCHITECTURE.md](ARCHITECTURE.md): data sources, schema, API and the decisions behind them.

```
compose.yaml  the whole stack on one machine
frontend/     Next.js 16: search, /w/[word], /og/[key], Telegram
backend/      FastAPI + PostgreSQL 16 (Docker): /api/check, /api/ai-analyze, /health
  etl/        builds the dictionary database from pinned sources
deploy/       production: Compose with published images and Caddy proxy
```

## Run with Docker

Needs only Docker with Compose. From the repository root:

```sh
docker compose up -d --build           # database, migration, API and web app
docker compose run --rm --build etl    # load the dictionaries (first time only)
```

Open <http://localhost:3000> and try `роварамі`, `сьнег`, `велосипед` and `мейсца`. Until
the second command has run, every word shows as not found. The API is on
<http://localhost:8000>.

The load downloads the pinned sources (kept in a volume for later runs) and replaces the
dataset in one transaction; the API keeps answering meanwhile. It takes a few minutes and
about 0.9 GB of database space. For a quick trial, load the small committed sample instead.
It **replaces** whatever is loaded:

```sh
docker compose run --rm --build etl python -m etl --sample
```

Everyday commands:

```sh
docker compose logs -f api web         # follow the logs
docker compose up -d --build           # apply code changes
docker compose down                    # stop; the data is kept
docker compose down -v                 # stop and delete the data
```

**Settings** are required before the first run: copy
[backend/.env.example](backend/.env.example) to `backend/.env` and fill in
`POSTGRES_PASSWORD` (letters and digits only, e.g. `openssl rand -hex 24`) and
`IP_HASH_SECRET` (`openssl rand -hex 32`). Fill in `DATABASE_URL` as well if running `uv`
directly outside Compose.

**AI analysis** needs `GEMINI_API_KEY` in `backend/.env`. To try the interface without a
key or any cost:

```sh
GEMINI_FAKE=true GEMINI_FAKE_DELAY_MS=6000 docker compose up -d
```

**Other ports**: set them in the shell, not in `backend/.env`, so the web app sees them
too, and allow the new web address:

```sh
WEB_PORT=3200 API_PORT=8200 ALLOWED_ORIGINS=http://localhost:3200 docker compose up -d --build
```

`DB_PORT` moves the database. The `NEXT_PUBLIC_*` values are compiled into the web app, so
changing one needs `--build`.

## Develop without rebuilding images

Needs [uv](https://docs.astral.sh/uv/), Node 22.18 or newer and pnpm; only the database
runs in Docker. If the whole stack is up, free the ports first with
`docker compose stop api web`.

Backend:

```sh
cd backend
docker compose up -d --wait db
uv run alembic upgrade head
uv run python -m etl --sample    # only for an empty database: it replaces the data
uv run uvicorn app.main:app --reload
```

Frontend, in a second terminal:

```sh
cd frontend
pnpm install
pnpm dev
```

If port 5432 or 8000 is taken, see `DB_PORT` and `DATABASE_URL` in
[backend/.env.example](backend/.env.example), and `uvicorn --port` with the two API URLs in
[frontend/.env.example](frontend/.env.example).

`uv run python -m etl` loads the full dictionaries, downloading into `backend/data-cache/`
(the bridge step runs `npm ci` in `etl/bridge` on first use). On the build machine it took
about two minutes and 0.8 GB of memory. `--skip-fetch` reuses downloaded files;
`--only grammardb,tarask,verbum,bridge` loads some stages (the result still replaces the
whole dataset). To refresh the data, change the pins in `etl/sources.toml` and run the ETL
this way once, which records new checksums.

## Tests

Backend tests require `TEST_DATABASE_URL` (database name must end in `_test`) and
`IP_HASH_SECRET`. In GitHub Actions, `POSTGRES_PASSWORD` and `IP_HASH_SECRET` come from
repository secrets.

```sh
cd backend  && TEST_DATABASE_URL="postgresql+asyncpg://krynica:<password>@localhost:5432/krynica_test" IP_HASH_SECRET="<secret>" uv run pytest && uv run ruff check     # needs the db service
cd frontend && pnpm lint && pnpm test && pnpm build
cd frontend && pnpm exec playwright install chromium  # once
cd frontend && pnpm test:e2e
```

The end-to-end tests start their own API (port 8100) on a fresh `krynica_e2e` database with
fake AI answers, build the frontend, serve it on port 3100 and drive it in Chromium at
390×844 and 1280×900, including a simulated Telegram. Screenshots and preview images go to
`frontend/test-results/screens` (or `SHOTS_DIR`). They overwrite `frontend/.next`, so run
`pnpm build` again before serving a production build.

## Configuration

### Backend (`backend/.env`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | **required** | SQLAlchemy asyncpg URL (Compose builds it from `POSTGRES_PASSWORD`) |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | CORS origins, comma-separated |
| `GEMINI_API_KEY` | empty | AI analysis answers 503 without it |
| `GEMINI_MODEL` | `gemini-3.8-flash` | |
| `GEMINI_MODEL_DEEP` | empty | optional model override for deep text review (defaults to `GEMINI_MODEL`) |
| `GEMINI_FAKE`, `GEMINI_FAKE_DELAY_MS` | `false`, `0` | canned answers for local testing |
| `AI_CREDITS_PER_WEEK` | `10` | uncached AI breakdowns per visitor per week (Monday 00:00 UTC); stored answers are free |
| `AI_GLOBAL_PER_DAY` | `500` | uncached AI calls in total per UTC day |
| `POPULAR_SIZE`, `POPULAR_DAYS`, `POPULAR_MIN_VISITORS` | `5`, `7`, `3` | popular searches: top N of the last D days, each from at least this many visitors |
| `HITS_PER_HOUR` | `60` | search reports accepted per visitor per hour |
| `IP_HASH_SECRET` | **required** | salt for hashed IPs (`openssl rand -hex 32`) |
| `HTTP_CACHE_ENABLED` | `false` | `Cache-Control` on dictionary answers |
| `HTTP_CACHE_TTL` | `604800` | seconds |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1` | proxies trusted for the client IP; fixed in production |
| `TELEGRAM_BOT_TOKEN`, `ADMIN_TELEGRAM_IDS` | empty | optional Telegram Mini App auth for `/admin` (comma-separated Telegram user IDs) |
| `PROMPT_VERSION` | `v1` | change to discard cached AI answers |
| `POSTGRES_PASSWORD` | **required** | Compose only; letters and digits only (`openssl rand -hex 24`) |
| `DB_PORT`, `API_PORT` | `5432`, `8000` | Compose only, bound to 127.0.0.1 |
| `WEB_PORT` | `3000` | root `compose.yaml` only; set it in the shell |
| `GEMINI_TIMEOUT`, `AI_MAX_CONCURRENCY` | `20`, `4` | seconds per AI call; calls at once per worker |

### Frontend (`frontend/.env.local`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `BACKEND_API_URL` | `http://localhost:8000` | used by server rendering and preview images |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | used by the browser; fixed at build time |
| `CACHE_ENABLED` | `false` | 7-day caching of server lookups and preview images |
| `NEXT_PUBLIC_SITE_URL` | current origin | public address in share links and previews |
| `NEXT_PUBLIC_TELEGRAM_URL` | empty | adds a «Telegram» header link |

### Home page data

The word of the day is picked by the first request of each UTC day and kept in `word_of_day`;
popular searches are counted in `search_hits`. Dictionary reloads leave both alone. By
hand, locally (on the server, `make psql` opens the same prompt):

```sh
# Choose the word for a date (replaces a pick already made for it)
docker compose exec db psql -U krynica -c "INSERT INTO word_of_day (day, key) VALUES ('2027-03-25', 'воля') ON CONFLICT (day) DO UPDATE SET key = EXCLUDED.key"
# Keep a word off the popular list (lang: be or ru)
docker compose exec db psql -U krynica -c "INSERT INTO hidden_words VALUES ('слова', 'be')"
```

## Deploy

One server runs everything. GitHub Actions builds the images and the server only pulls them:

```
push to main -> Run tests -> Publish images (ghcr.io) -> on the server: make deploy

visitor -> Cloudflare (HTTPS) -> caddy (:80/:443) -> /api/*, /health: api -> db
                                                    -> everything else: web
```

Caddy serves HTTPS on port 443 with an internal certificate (`tls internal`) for Cloudflare
Full SSL (no public certificate setup is needed). The settings are in `deploy/.env`,
described in [deploy/.env.example](deploy/.env.example).

### Once

1. **GitHub**: push the repository. [Run tests](.github/workflows/tests.yml) runs on every
   push; when it passes on `main`, [Publish images](.github/workflows/publish-images.yml)
   pushes `krynica-api`, `krynica-etl` and `krynica-web`. The web image is built for
   `https://krynica.essentis.xyz`. For another address or a Telegram link, set the repository
   variables `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_TELEGRAM_URL` and run Publish images
   again.
2. **Server**: Linux, x86-64, 2 vCPU and 4 GB (a dictionary load needs about 1.5 GB free
   memory, the database about 2 GB of disk while reloading). Install `git`, `make` and Docker
   Engine 25 or later with the Compose plugin. SSH and ports 80/443 must be reachable from
   outside (ports 80/443 can optionally be restricted to Cloudflare IP ranges).
3. **Code**: clone the repository on the server. It and its images are public, so no key or
   registry login is needed:
   ```sh
   git clone https://github.com/danoctua/krynica.git && cd krynica
   ```
4. **Cloudflare**: create a proxied (orange-cloud) `A` record for `krynica.essentis.xyz`
   pointing to the server's IP address. Standard Automatic / **Full** SSL mode works out of
   the box (Caddy answers on port 443 with `tls internal`). Turn on *Always Use HTTPS* for the
   zone, or with a redirect rule for this name only.
5. **Settings**, in the repository on the server:
   ```sh
   cp deploy/.env.example deploy/.env && chmod 600 deploy/.env
   ```
   Fill in `POSTGRES_PASSWORD` (before the first start: the database keeps it),
   `IP_HASH_SECRET` and `GEMINI_API_KEY`. If the repository belongs to another GitHub owner
   than the default, set `IMAGE_REGISTRY`.
6. **Start and load**:
   ```sh
   make deploy
   make load-data
   curl https://krynica.essentis.xyz/health
   ```
7. **Telegram**: in @BotFather run `/newbot`, then `/newapp` with the URL
   `https://krynica.essentis.xyz`. Put the app link in the `NEXT_PUBLIC_TELEGRAM_URL`
   repository variable, run Publish images, then `make deploy`.

### Updates

Push to `main`, wait for Publish images to finish, then on the server:

```sh
make deploy
```

- **Pin or roll back**: `IMAGE_TAG=<full commit sha> make deploy`. An older image cannot
  start on a database that a newer one migrated: first undo the migration with the newer
  image (`docker compose -f deploy/compose.yaml run --rm migrate alembic downgrade
  <revision>`), which deletes what the newer tables hold.
- **Dictionaries**: change the pins in `backend/etl/sources.toml`, publish, `make load-data`.
- **Logs**: `make logs`; each container keeps at most 50 MB.
- **Backup**: `make backup` writes `backup-<date>.sql.gz` with what a dictionary load cannot
  rebuild: AI answers, credits, words of the day and hidden words. Copy it off the server.
- **Caching**: once everything looks right, set `CACHE_ENABLED=true` in `deploy/.env` and
  run `make deploy`. A new AI result can then take up to 7 days to show on an already cached
  word page.

## Data and licences

| Source | Used for | Licence |
| --- | --- | --- |
| [GrammarDB](https://github.com/Belarus/GrammarDB) (bnkorpus.info) | official orthography, word forms | CC BY-SA 4.0 |
| [spell-be-tarask](https://github.com/375gnu/spell-be-tarask) | classical orthography | CC BY-SA 3.0 |
| [verbum.by sources](https://github.com/verbumby/slouniki) | Russian and Belarusian glosses | none stated |
| [taraskevizer](https://github.com/GooseOb/taraskevizer) | official to classical conversion | MIT |
| pymorphy3, OpenCorpora | Russian lemmas | MIT, CC BY-SA |
| IBM Plex Sans, Alegreya | type | SIL OFL |

Only a word's presence and short glosses are stored, never full dictionary articles. The
combined dataset derives from CC BY-SA material, so publish it only under CC BY-SA.
