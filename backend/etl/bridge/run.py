"""Run the Node converter and keep the pairs that exist in the classical word list."""

import json
import logging
import shutil
import subprocess
import tempfile
from collections.abc import Collection, Iterable, Iterator
from pathlib import Path

from app.core.normalize import InvalidWord, normalize_phrase

log = logging.getLogger("etl.bridge")

BRIDGE_DIR = Path(__file__).resolve().parent


def ensure_installed() -> None:
    if (BRIDGE_DIR / "node_modules" / "taraskevizer").exists():
        return
    npm = shutil.which("npm")
    if not npm:
        raise RuntimeError("Node.js and npm are required for the bridge step")
    log.info("installing converter dependencies")
    subprocess.run(
        [npm, "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"],
        cwd=BRIDGE_DIR,
        check=True,
    )


def convert(words: Iterable[str]) -> Iterator[tuple[str, list[str]]]:
    ensure_installed()
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js is required for the bridge step")
    # Files rather than pipes: writing all input before reading output cannot deadlock.
    with tempfile.TemporaryFile("w+", encoding="utf-8") as source:
        with tempfile.TemporaryFile("w+", encoding="utf-8") as target:
            for word in words:
                source.write(json.dumps({"in": word}, ensure_ascii=False) + "\n")
            source.seek(0)
            subprocess.run(
                [node, str(BRIDGE_DIR / "convert.mjs")], stdin=source, stdout=target, check=True
            )
            target.seek(0)
            for line in target:
                record = json.loads(line)
                yield record["in"], record["out"]


def matching_pairs(
    official_keys: Iterable[str], classical_keys: Collection[str]
) -> Iterator[tuple[str, str]]:
    """Yield (official_key, classical_key) pairs whose spellings differ."""
    for word, outputs in convert(sorted(official_keys)):
        keys = set()
        for output in outputs:
            try:
                keys.add(normalize_phrase(output))
            except InvalidWord:
                continue
        # Spelled the same in both standards: it is one row, and other variants offered by
        # the converter (lexical alternatives such as горад/места) are not orthography pairs.
        if word in keys and word in classical_keys:
            continue
        for key in sorted(keys):
            if key != word and key in classical_keys:
                yield word, key
