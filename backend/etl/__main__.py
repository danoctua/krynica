"""`uv run python -m etl [--sample] [--skip-fetch] [--only grammardb,tarask,verbum,bridge]`"""

import argparse
import asyncio
import logging

from app.settings import DatabaseSettings
from etl import fetch
from etl.load import STAGES, load

SAMPLE_DIR = fetch.ETL_DIR / "fixtures" / "sample"
SAMPLE_INPUTS = {
    "grammardb": SAMPLE_DIR / "grammardb",
    "tarask": SAMPLE_DIR / "wordlist",
    "rbs10": SAMPLE_DIR / "rbs10.html",
    "brs": SAMPLE_DIR / "brs.dsl",
    "tsblm2022": SAMPLE_DIR / "tsblm2022.html",
    "esbm": SAMPLE_DIR / "esbm.html",
}


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m etl", description=__doc__)
    parser.add_argument("--sample", action="store_true", help="load only the committed fixtures")
    parser.add_argument("--skip-fetch", action="store_true", help="use files already downloaded")
    parser.add_argument(
        "--only",
        default=",".join(STAGES),
        help="comma-separated stages to load; the result replaces the whole dataset",
    )
    args = parser.parse_args()
    stages = [s.strip() for s in args.only.split(",") if s.strip()]
    if unknown := set(stages) - set(STAGES):
        parser.error(f"unknown stage(s): {', '.join(sorted(unknown))}")

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)

    if args.sample:
        inputs = SAMPLE_INPUTS
    elif args.skip_fetch:
        inputs = fetch.paths()
    else:
        inputs = fetch.fetch_all()
    asyncio.run(load(DatabaseSettings().database_url, inputs, sample=args.sample, stages=stages))


if __name__ == "__main__":
    main()
