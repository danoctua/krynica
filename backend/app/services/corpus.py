"""Client, parser, and PostgreSQL cache for bnkorpus.info (БНК)."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Literal, Protocol
from urllib.parse import quote

import httpx
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.normalize import InvalidWord, normalize
from app.models import CorpusCache
from app.schemas import (
    CorpusCluster,
    CorpusExample,
    CorpusResponse,
    CorpusSubcorpus,
    CorpusToken,
)
from app.settings import Settings

log = logging.getLogger("krynica.corpus")

DEFAULT_SUBCORPUSES: tuple[str, ...] = ("teksty", "pieraklady", "sajty", "hukavy")
SUBCORPUS_KEY = f"exact:{','.join(sorted(DEFAULT_SUBCORPUSES))}"
CorpusQueryMode = Literal["EXACT", "ALL_FORMS"]
SUBCORPUS_LABELS: dict[str, str] = {
    "teksty": "Асноўны корпус",
    "pieraklady": "Пераклады",
    "sajty": "Вэб-рэсурсы",
    "hukavy": "Аўдыякорпус",
}

MAX_EXAMPLES = 5
MAX_FETCH_DOCS = 12
MAX_CLUSTERS = 8


class CorpusUnavailable(Exception):
    pass


def _subcorpus_key(mode: CorpusQueryMode, is_phrase: bool) -> str:
    if mode == "EXACT" and not is_phrase:
        return SUBCORPUS_KEY
    prefix = "chain_" if is_phrase else ""
    return f"{prefix}{mode.lower()}:{','.join(sorted(DEFAULT_SUBCORPUSES))}"


def _normalize_corpus_query(raw: str) -> str:
    parts = [p for p in raw.strip().split() if p]
    if not 1 <= len(parts) <= 3:
        raise InvalidWord(raw[:80])
    return " ".join(normalize(p) for p in parts)


def build_search_params(
    word: str,
    subcorpuses: Sequence[str] = DEFAULT_SUBCORPUSES,
    *,
    mode: CorpusQueryMode = "EXACT",
) -> dict:
    tokens = [tok for tok in word.strip().split() if tok] or [word]
    chain_words = [
        {
            "mode": mode,
            "variants": False,
            "word": tok,
            "regexp": False,
            # BNK silently returns 0 hits if grammar is "" instead of JSON null.
            "grammar": None,
        }
        for tok in tokens[:3]
    ]
    return {
        "textStandard": {"subcorpuses": list(subcorpuses)},
        "lang": "bel",
        "chains": [
            {
                "words": chain_words,
                # BNK returns HTTP 500 if seps contains objects instead of strings.
                "seps": [""] * (len(chain_words) + 1),
            }
        ],
    }


def build_cluster_params(
    word: str, subcorpuses: Sequence[str] = DEFAULT_SUBCORPUSES
) -> dict:
    return {
        "textStandard": {"subcorpuses": list(subcorpuses)},
        "lang": "bel",
        "word": {
            "mode": "EXACT",
            "variants": False,
            "word": word,
            "regexp": False,
            "grammar": None,
        },
        "wordsBefore": 1,
        "wordsAfter": 1,
    }


def build_deep_link(
    word: str,
    base_url: str = "https://bnkorpus.info",
    subcorpuses: Sequence[str] = DEFAULT_SUBCORPUSES,
    *,
    mode: CorpusQueryMode = "EXACT",
) -> str:
    params = build_search_params(word, subcorpuses, mode=mode)
    encoded = quote(
        json.dumps(params, ensure_ascii=False, separators=(",", ":")),
        safe=":,{}[]\"",
    )
    return f"{base_url.rstrip('/')}/korpus.html#search:{encoded}"


class CorpusClient(Protocol):
    async def search(self, params: dict) -> dict: ...

    async def total_count(self, params: dict) -> int: ...

    async def sentences(self, params: dict, doc_ids: list[int]) -> list[dict]: ...

    async def cluster(self, params_cluster: dict) -> list[dict]: ...


class HttpCorpusClient:
    """Async HTTP client for bnkorpus.info JSON endpoints."""

    def __init__(self, base_url: str, timeout: float, user_agent: str):
        self._base = base_url.rstrip("/")
        self._timeout = timeout
        self._headers = {
            "User-Agent": user_agent,
            "Accept": "application/json",
        }

    async def _post_json(self, path: str, payload: dict) -> object:
        url = f"{self._base}{path}"
        try:
            async with httpx.AsyncClient(
                timeout=self._timeout, headers=self._headers
            ) as client:
                resp = await client.post(url, json=payload)
        except httpx.HTTPError as error:
            log.warning("bnkorpus request error on %s: %s", path, type(error).__name__)
            raise CorpusUnavailable from error

        if resp.status_code != 200:
            log.warning("bnkorpus status %s on %s", resp.status_code, path)
            raise CorpusUnavailable

        try:
            return resp.json()
        except ValueError as error:
            log.warning("bnkorpus invalid JSON on %s", path)
            raise CorpusUnavailable from error

    async def search(self, params: dict) -> dict:
        data = await self._post_json(
            "/korpus/korpus/search", {"params": params, "latest": None}
        )
        if not isinstance(data, dict) or data.get("error") is not None:
            raise CorpusUnavailable
        return data

    async def total_count(self, params: dict) -> int:
        data = await self._post_json(
            "/korpus/korpus/searchTotalCount", {"params": params, "latest": None}
        )
        if not isinstance(data, dict) or data.get("error") is not None:
            raise CorpusUnavailable
        count = data.get("totalCount")
        if not isinstance(count, int):
            raise CorpusUnavailable
        return max(0, count)

    async def sentences(self, params: dict, doc_ids: list[int]) -> list[dict]:
        if not doc_ids:
            return []
        data = await self._post_json(
            "/korpus/korpus/sentences", {"params": params, "list": doc_ids}
        )
        if not isinstance(data, list):
            raise CorpusUnavailable
        return data

    async def cluster(self, params_cluster: dict) -> list[dict]:
        data = await self._post_json("/korpus/korpus/cluster", params_cluster)
        if not isinstance(data, dict) or data.get("error") is not None:
            raise CorpusUnavailable
        rows = data.get("rows")
        if not isinstance(rows, list):
            raise CorpusUnavailable
        return rows


def _clean_text(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = " ".join(value.split()).strip()
    return cleaned or None


def _build_tokens(words_raw: list[dict]) -> list[CorpusToken]:
    tokens: list[CorpusToken] = []

    def push(text: str, matched: bool) -> None:
        if not text:
            return
        if not matched and tokens and not tokens[-1].matched:
            tokens[-1].text += text
        else:
            tokens.append(CorpusToken(text=text, matched=matched))

    for entry in words_raw:
        if not isinstance(entry, dict):
            continue
        word = entry.get("word")
        tail = entry.get("tail")
        if isinstance(word, str) and word:
            push(word, bool(entry.get("requestedWord")))
        if isinstance(tail, str) and tail:
            push(tail, False)

    while tokens and not tokens[0].matched:
        stripped = tokens[0].text.lstrip()
        if stripped:
            tokens[0].text = stripped
            break
        tokens.pop(0)

    while tokens and not tokens[-1].matched:
        stripped = tokens[-1].text.rstrip()
        if stripped:
            tokens[-1].text = stripped
            break
        tokens.pop()

    return tokens


def _parse_single_example(item: dict) -> CorpusExample | None:
    if not isinstance(item, dict):
        return None
    text_blocks = item.get("text")
    if not isinstance(text_blocks, list) or not text_blocks:
        return None

    matched_words_raw: list[dict] | None = None
    for block in text_blocks:
        if not isinstance(block, dict):
            continue
        sents = block.get("sentences")
        if not isinstance(sents, list):
            continue
        for sent in sents:
            if not isinstance(sent, dict):
                continue
            words = sent.get("words")
            if isinstance(words, list) and any(
                isinstance(w, dict) and w.get("requestedWord") for w in words
            ):
                matched_words_raw = words
                break
        if matched_words_raw is not None:
            break

    if matched_words_raw is None:
        return None

    tokens = _build_tokens(matched_words_raw)
    if not tokens:
        return None
    sentence_text = "".join(tok.text for tok in tokens).strip()
    if not sentence_text:
        return None

    doc = item.get("doc") if isinstance(item.get("doc"), dict) else {}
    subcorpus = doc.get("subcorpus") if isinstance(doc.get("subcorpus"), str) else ""
    if not subcorpus:
        subcorpus = "teksty"
    subcorpus_label = SUBCORPUS_LABELS.get(subcorpus, subcorpus)

    raw_genres = doc.get("styleGenres")
    style_genres: list[str] = []
    if isinstance(raw_genres, list):
        for g in raw_genres:
            if isinstance(g, str):
                for part in g.split(","):
                    cleaned = part.strip()
                    if cleaned and cleaned not in style_genres:
                        style_genres.append(cleaned)

    subtexts = doc.get("subtexts") if isinstance(doc.get("subtexts"), list) else []
    first_sub = subtexts[0] if subtexts and isinstance(subtexts[0], dict) else {}

    authors_raw = first_sub.get("authors")
    author: str | None = None
    if isinstance(authors_raw, list):
        joined = ", ".join(
            a.strip() for a in authors_raw if isinstance(a, str) and a.strip()
        )
        author = joined or None

    title = _clean_text(first_sub.get("title"))
    if title and author:
        if title.startswith(f"{author}."):
            stripped_title = title[len(author) + 1 :].strip()
            if stripped_title:
                title = stripped_title
        else:
            author_parts = author.split()
            if len(author_parts) == 2:
                reversed_author = f"{author_parts[1]} {author_parts[0]}"
                if title.startswith(f"{reversed_author}."):
                    stripped_title = title[len(reversed_author) + 1 :].strip()
                    if stripped_title:
                        title = stripped_title
                        author = reversed_author

    year = _clean_text(first_sub.get("publicationTime")) or _clean_text(
        first_sub.get("creationTime")
    )
    source_link = _clean_text(first_sub.get("sourceLink"))
    if source_link and not source_link.startswith(("http://", "https://")):
        source_link = None

    return CorpusExample(
        tokens=tokens,
        text=sentence_text,
        subcorpus=subcorpus,
        subcorpus_label=subcorpus_label,
        author=author,
        title=title,
        year=year,
        style_genres=style_genres[:4],
        source_link=source_link,
    )


def _parse_examples(
    raw_items: list[dict], limit: int = MAX_EXAMPLES
) -> list[CorpusExample]:
    parsed: list[CorpusExample] = []
    seen_texts: set[str] = set()
    for item in raw_items:
        ex = _parse_single_example(item)
        if ex is None or ex.text in seen_texts:
            continue
        seen_texts.add(ex.text)
        parsed.append(ex)

    if len(parsed) <= limit:
        return parsed

    # Pick one per subcorpus first for diversity, then fill remaining slots in order.
    selected: list[CorpusExample] = []
    used_indices: set[int] = set()
    for sc in DEFAULT_SUBCORPUSES:
        for idx, ex in enumerate(parsed):
            if idx not in used_indices and ex.subcorpus == sc:
                selected.append(ex)
                used_indices.add(idx)
                break
        if len(selected) >= limit:
            return selected[:limit]

    for idx, ex in enumerate(parsed):
        if idx not in used_indices:
            selected.append(ex)
        if len(selected) >= limit:
            break
    return selected


def _parse_clusters(rows: list[dict], limit: int = MAX_CLUSTERS) -> list[CorpusCluster]:
    out: list[CorpusCluster] = []
    seen: set[str] = set()
    for row in rows:
        if not isinstance(row, dict):
            continue
        word = row.get("word")
        count = row.get("count")
        if not isinstance(word, str) or not word.strip() or not isinstance(count, int):
            continue
        before = [
            w.strip()
            for w in (row.get("wordsBefore") or [])
            if isinstance(w, str) and w.strip()
        ]
        after = [
            w.strip()
            for w in (row.get("wordsAfter") or [])
            if isinstance(w, str) and w.strip()
        ]
        parts = [*before, word.strip(), *after]
        if len(parts) < 2:
            continue
        phrase = " ".join(parts)
        norm_phrase = phrase.lower()
        if norm_phrase in seen:
            continue
        seen.add(norm_phrase)
        out.append(CorpusCluster(phrase=phrase, count=count))
        if len(out) >= limit:
            break
    return out


class CorpusService:
    """Cached, single-flight gateway to bnkorpus.info."""

    def __init__(
        self,
        settings: Settings,
        sessions: async_sessionmaker[AsyncSession],
        client: CorpusClient | None = None,
    ):
        self.settings = settings
        self.sessions = sessions
        self.client: CorpusClient | None = (
            client
            if client is not None
            else (
                HttpCorpusClient(
                    settings.bnkorpus_base_url,
                    settings.bnkorpus_timeout,
                    settings.bnkorpus_user_agent,
                )
                if settings.bnkorpus_enabled
                else None
            )
        )
        self._slots = asyncio.Semaphore(max(1, settings.bnkorpus_max_concurrency))
        self._inflight: dict[str, asyncio.Task[tuple[CorpusResponse, list[CorpusCluster]]]] = {}

    def _from_cache_row(
        self,
        row: CorpusCache,
        *,
        query: str,
        key: str,
    ) -> tuple[CorpusResponse, list[CorpusCluster] | None]:
        payload = row.response_json
        raw_resp = payload.get("response", payload)
        resp = CorpusResponse.model_validate(
            {
                **raw_resp,
                "query": query,
                "key": key,
                "cached": True,
            }
        )
        raw_clusters = payload.get("clusters")
        clusters = (
            [CorpusCluster.model_validate(c) for c in raw_clusters]
            if isinstance(raw_clusters, list)
            else None
        )
        return resp, clusters

    async def _store_cache(
        self,
        key: str,
        resp: CorpusResponse,
        clusters: list[CorpusCluster] | None,
        now: datetime,
        *,
        subcorpuses_key: str = SUBCORPUS_KEY,
    ) -> None:
        found = resp.total_count > 0
        ttl_days = (
            self.settings.bnkorpus_cache_ttl_found_days
            if found
            else self.settings.bnkorpus_cache_ttl_empty_days
        )
        expires_at = now + timedelta(days=ttl_days)
        stored_resp = resp.model_dump(mode="json", exclude={"query", "cached"})
        payload = {
            "response": stored_resp,
            "clusters": (
                [c.model_dump(mode="json") for c in clusters]
                if clusters is not None
                else None
            ),
        }
        stmt = (
            insert(CorpusCache)
            .values(
                normalized_word=key,
                subcorpuses_key=subcorpuses_key,
                found=found,
                response_json=payload,
                fetched_at=now,
                expires_at=expires_at,
            )
            .on_conflict_do_update(
                index_elements=[CorpusCache.normalized_word, CorpusCache.subcorpuses_key],
                set_={
                    "found": found,
                    "response_json": payload,
                    "fetched_at": now,
                    "expires_at": expires_at,
                },
            )
        )
        async with self.sessions() as session, session.begin():
            await session.execute(stmt)

    async def _fetch_live(
        self,
        key: str,
        query: str,
        *,
        mode: CorpusQueryMode = "EXACT",
        include_clusters: bool,
        existing_resp: CorpusResponse | None = None,
    ) -> tuple[CorpusResponse, list[CorpusCluster]]:
        if self.client is None:
            raise CorpusUnavailable

        is_phrase = " " in key
        sc_key = _subcorpus_key(mode, is_phrase)
        allow_clusters = include_clusters and not is_phrase

        async with self._slots:
            if existing_resp is not None:
                resp = existing_resp.model_copy(update={"query": query, "cached": False})
                clusters: list[CorpusCluster] = []
                if resp.total_count > 0 and allow_clusters:
                    rows = await self.client.cluster(build_cluster_params(key))
                    clusters = _parse_clusters(rows)
                await self._store_cache(
                    key,
                    resp,
                    clusters if allow_clusters else None,
                    datetime.now(UTC),
                    subcorpuses_key=sc_key,
                )
                return resp, clusters

            params = build_search_params(key, mode=mode)
            search_data, total = await asyncio.gather(
                self.client.search(params),
                self.client.total_count(params),
            )
            found_ids = [
                doc_id
                for doc_id in (search_data.get("foundIDs") or [])
                if isinstance(doc_id, int)
            ][:MAX_FETCH_DOCS]

            examples: list[CorpusExample] = []
            clusters = []
            if found_ids:
                if allow_clusters and total > 0:
                    raw_sentences, raw_clusters = await asyncio.gather(
                        self.client.sentences(params, found_ids),
                        self.client.cluster(build_cluster_params(key)),
                    )
                    clusters = _parse_clusters(raw_clusters)
                else:
                    raw_sentences = await self.client.sentences(params, found_ids)
                examples = _parse_examples(raw_sentences, limit=MAX_EXAMPLES)
            elif allow_clusters and total > 0:
                raw_clusters = await self.client.cluster(build_cluster_params(key))
                clusters = _parse_clusters(raw_clusters)

            subcorpuses: list[CorpusSubcorpus] = []
            seen_sc: set[str] = set()
            for ex in examples:
                if ex.subcorpus not in seen_sc:
                    seen_sc.add(ex.subcorpus)
                    subcorpuses.append(
                        CorpusSubcorpus(id=ex.subcorpus, label=ex.subcorpus_label)
                    )

            resp = CorpusResponse(
                query=query,
                key=key,
                total_count=total,
                subcorpuses=subcorpuses,
                examples=examples,
                deep_link=build_deep_link(key, self.settings.bnkorpus_base_url, mode=mode),
                cached=False,
            )
            await self._store_cache(
                key,
                resp,
                clusters if allow_clusters else ([] if total == 0 else None),
                datetime.now(UTC),
                subcorpuses_key=sc_key,
            )
            return resp, clusters

    async def _lookup_normalized(
        self,
        key: str,
        display_query: str,
        *,
        mode: CorpusQueryMode = "EXACT",
        include_clusters: bool = False,
    ) -> tuple[CorpusResponse, list[CorpusCluster]]:
        is_phrase = " " in key
        sc_key = _subcorpus_key(mode, is_phrase)
        need_clusters = include_clusters and not is_phrase
        now = datetime.now(UTC)

        existing_resp: CorpusResponse | None = None
        async with self.sessions() as session:
            row = await session.scalar(
                select(CorpusCache).where(
                    CorpusCache.normalized_word == key,
                    CorpusCache.subcorpuses_key == sc_key,
                    CorpusCache.expires_at > now,
                )
            )
            if row is not None:
                resp, clusters = self._from_cache_row(row, query=display_query, key=key)
                if not need_clusters or clusters is not None or resp.total_count == 0:
                    return resp, (clusters or [])
                existing_resp = resp

        flight_key = f"{sc_key}:{key}:{'1' if need_clusters else '0'}"
        task = self._inflight.get(flight_key)
        created = False
        if task is None:
            task = asyncio.create_task(
                self._fetch_live(
                    key,
                    display_query,
                    mode=mode,
                    include_clusters=need_clusters,
                    existing_resp=existing_resp,
                )
            )
            self._inflight[flight_key] = task
            created = True
        try:
            resp, clusters = await asyncio.shield(task)
            if not created:
                resp = resp.model_copy(update={"query": display_query})
            return resp, clusters
        finally:
            if created:
                self._inflight.pop(flight_key, None)

    async def lookup_word(
        self,
        word: str,
        *,
        query: str | None = None,
        include_clusters: bool = False,
    ) -> tuple[CorpusResponse, list[CorpusCluster]]:
        key = normalize(word)
        display_query = (query if query is not None else word).strip() or key
        return await self._lookup_normalized(
            key, display_query, mode="EXACT", include_clusters=include_clusters
        )

    async def lookup_query(
        self,
        query: str,
        *,
        mode: CorpusQueryMode = "EXACT",
        include_clusters: bool = False,
    ) -> tuple[CorpusResponse, list[CorpusCluster]]:
        key = _normalize_corpus_query(query)
        display_query = query.strip() or key
        return await self._lookup_normalized(
            key, display_query, mode=mode, include_clusters=include_clusters
        )

    async def lookup_queries_batch(
        self,
        queries: Sequence[tuple[str, CorpusQueryMode]],
        *,
        include_clusters: bool = False,
        max_queries: int = 24,
        deadline_seconds: float | None = 8.0,
    ) -> dict[tuple[str, str], tuple[CorpusResponse, list[CorpusCluster]]]:
        deduped: list[tuple[str, CorpusQueryMode, str]] = []
        seen: set[tuple[str, str]] = set()
        for raw_q, mode in queries:
            try:
                key = _normalize_corpus_query(raw_q)
            except InvalidWord:
                continue
            pair = (key, mode)
            if pair in seen:
                continue
            seen.add(pair)
            deduped.append((key, mode, _subcorpus_key(mode, " " in key)))
            if len(deduped) >= max_queries:
                break

        if not deduped:
            return {}

        now = datetime.now(UTC)
        results: dict[tuple[str, str], tuple[CorpusResponse, list[CorpusCluster]]] = {}
        cached_partial: dict[tuple[str, str], CorpusResponse] = {}

        unique_keys = list({k for k, _, _ in deduped})
        unique_sc_keys = list({sc for _, _, sc in deduped})

        async with self.sessions() as session:
            rows = (
                await session.scalars(
                    select(CorpusCache).where(
                        CorpusCache.normalized_word.in_(unique_keys),
                        CorpusCache.subcorpuses_key.in_(unique_sc_keys),
                        CorpusCache.expires_at > now,
                    )
                )
            ).all()
            row_map = {(r.normalized_word, r.subcorpuses_key): r for r in rows}
            for key, mode, sc_key in deduped:
                row = row_map.get((key, sc_key))
                if row is None:
                    continue
                resp, clusters = self._from_cache_row(row, query=key, key=key)
                need_clusters = include_clusters and " " not in key
                if not need_clusters or clusters is not None or resp.total_count == 0:
                    results[(key, mode)] = (resp, clusters or [])
                else:
                    cached_partial[(key, mode)] = resp

        missing = [(k, m) for k, m, _ in deduped if (k, m) not in results]
        if not missing:
            return results

        if self.client is None:
            if not results:
                raise CorpusUnavailable
            return results

        async def fetch_one(
            k: str, m: CorpusQueryMode
        ) -> tuple[str, CorpusQueryMode, tuple[CorpusResponse, list[CorpusCluster]]]:
            need_clusters = include_clusters and " " not in k
            if (k, m) in cached_partial:
                data = await self._fetch_live(
                    k,
                    k,
                    mode=m,
                    include_clusters=need_clusters,
                    existing_resp=cached_partial[(k, m)],
                )
            else:
                data = await self._lookup_normalized(
                    k, k, mode=m, include_clusters=need_clusters
                )
            return k, m, data

        tasks: dict[asyncio.Task, tuple[str, CorpusQueryMode]] = {
            asyncio.create_task(fetch_one(k, m)): (k, m) for k, m in missing
        }
        done, pending = await asyncio.wait(tasks.keys(), timeout=deadline_seconds)
        for task in pending:
            task.cancel()
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)

        unavailable_count = 0
        for task in done:
            try:
                k, m, data = task.result()
                results[(k, m)] = data
            except CorpusUnavailable:
                unavailable_count += 1
            except Exception as error:
                unavailable_count += 1
                log.warning("corpus batch item failed: %s", type(error).__name__)

        if not pending and unavailable_count == len(missing) and not results:
            raise CorpusUnavailable
        return results

    async def lookup_batch(
        self,
        words: Sequence[str],
        *,
        include_clusters: bool = False,
        max_words: int = 6,
    ) -> dict[str, tuple[CorpusResponse, list[CorpusCluster]]]:
        paired = await self.lookup_queries_batch(
            [(w, "EXACT") for w in words],
            include_clusters=include_clusters,
            max_queries=max_words,
            deadline_seconds=None,
        )
        return {k: data for (k, _mode), data in paired.items()}

    async def prune_expired(self, session: AsyncSession) -> int:
        async with session.begin():
            result = await session.execute(
                delete(CorpusCache).where(CorpusCache.expires_at < datetime.now(UTC))
            )
        deleted = result.rowcount or 0
        if deleted:
            log.info("pruned %d expired corpus_cache rows", deleted)
        return deleted
