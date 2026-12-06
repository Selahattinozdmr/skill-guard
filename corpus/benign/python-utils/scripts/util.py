"""Validates a JSON document and prints a one-line summary."""

import json
import sys
from pathlib import Path


def summarize(path: Path) -> str:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        return f"{path.name}: {type(data).__name__}"
    return f"{path.name}: {len(data)} top-level keys"


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print("usage: util.py FILE", file=sys.stderr)
        return 2
    print(summarize(Path(argv[0])))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
