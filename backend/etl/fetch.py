"""Download the pinned source files into data-cache/ and verify their checksums."""

import hashlib
import logging
import shutil
import tomllib
import zipfile
from pathlib import Path

import httpx

log = logging.getLogger("etl.fetch")

ETL_DIR = Path(__file__).resolve().parent
CACHE_DIR = ETL_DIR.parent / "data-cache"
SOURCES_TOML = ETL_DIR / "sources.toml"


def load_config() -> dict:
    return tomllib.loads(SOURCES_TOML.read_text())


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def download(url: str, target: Path) -> None:
    partial = target.with_name(target.name + ".part")
    with httpx.stream("GET", url, follow_redirects=True, timeout=120) as response:
        response.raise_for_status()
        with partial.open("wb") as handle:
            for chunk in response.iter_bytes(1 << 20):
                handle.write(chunk)
    partial.rename(target)


def record_checksum(url: str, digest: str) -> None:
    """Pin a file on first download by writing its checksum next to its URL."""
    text = SOURCES_TOML.read_text()
    head, found, tail = text.partition(f'url = "{url}"')
    if not found:
        return
    tail = tail.replace('sha256 = ""', f'sha256 = "{digest}"', 1)
    try:
        SOURCES_TOML.write_text(head + found + tail)
    except OSError:
        log.warning("could not record checksum for %s: %s", url, digest)


def fetch_file(spec: dict, cache: Path) -> Path:
    target = cache / spec["path"]
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.exists():
        log.info("downloading %s", spec["url"])
        download(spec["url"], target)
    digest = sha256_of(target)
    if not spec["sha256"]:
        log.warning("recording checksum of %s: %s", spec["path"], digest)
        record_checksum(spec["url"], digest)
    elif digest != spec["sha256"]:
        raise RuntimeError(
            f"checksum mismatch for {target}: expected {spec['sha256']}, got {digest}. "
            "Delete the file to download it again."
        )
    return target


def unzip_grammardb(archive: Path, cache: Path) -> Path:
    target = cache / "grammardb"
    marker = target / ".complete"
    digest = sha256_of(archive)
    if marker.exists() and marker.read_text() == digest:
        return target
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir(parents=True)
    with zipfile.ZipFile(archive) as zf:
        # Only the top-level XML paradigm files are needed.
        for name in zf.namelist():
            if name.endswith(".xml") and "/" not in name:
                zf.extract(name, target)
    marker.write_text(digest)
    return target


def paths(cache: Path = CACHE_DIR) -> dict[str, Path]:
    files = load_config()["files"]
    return {
        "grammardb": cache / "grammardb",
        "tarask": cache / files["tarask"]["path"],
        "rbs10": cache / files["rbs10"]["path"],
        "brs": cache / files["brs"]["path"],
        "tsblm2022": cache / files["tsblm2022"]["path"],
        "esbm": cache / files["esbm"]["path"],
        "tsbm1984": cache / files["tsbm1984"]["path"],
    }


def fetch_all(cache: Path = CACHE_DIR) -> dict[str, Path]:
    files = load_config()["files"]
    downloaded = {name: fetch_file(spec, cache) for name, spec in files.items()}
    unzip_grammardb(downloaded["grammardb"], cache)
    return paths(cache)
