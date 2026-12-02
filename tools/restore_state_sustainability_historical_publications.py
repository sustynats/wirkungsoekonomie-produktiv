#!/usr/bin/env python3
"""Restore committed historical content with the verified current site shell.

Several broad site generators normalize current UI structures across all HTML files.
The three #253 historical concept publications are an explicit exception: their
original prose is immutable and current semantics are supplied only through dated
addenda.  The committed page is therefore the canonical build input and is restored
after broad generators have run. Replace only the outer site components, which
the historical additions-only gate independently verifies against the renderer.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

from historical_navigation_shell import Components


ROOT = Path(__file__).resolve().parents[1]
PROTECTED_PATHS = (
    "wirkungsfelder/staat-recht-demokratie/wirkungshaushalt/index.html",
    "werkstatt/dossiers/staat-recht-demokratie/politische-wirkungspruefung/index.html",
    "werkstatt/dossiers/staat-recht-demokratie/detailkonzepte/politische-wirkungspruefung/index.html",
)


def committed_bytes(relative: str) -> bytes:
    result = subprocess.run(
        ["git", "show", f"HEAD:{relative}"],
        cwd=ROOT,
        check=False,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if result.returncode:
        raise RuntimeError(
            f"cannot restore protected historical publication {relative}: "
            f"{result.stderr.decode('utf-8', errors='replace').strip()}"
        )
    return result.stdout


def with_current_shell(source: bytes, relative: str) -> bytes:
    page = source.decode("utf-8")
    base = "../" * len(Path(relative).parent.parts)
    shell = json.loads(subprocess.check_output(
        ["node", "scripts/site/render-site-shell.mjs", "--json", "--base=" + base],
        cwd=ROOT, text=True,
    ))
    ranges = Components(page).ranges
    for start, end, kind in sorted(ranges, reverse=True):
        page = page[:start] + shell[kind] + page[end:]
    return page.encode("utf-8")


def main() -> int:
    changed = []
    for relative in PROTECTED_PATHS:
        path = ROOT / relative
        expected = with_current_shell(committed_bytes(relative), relative)
        if not path.exists() or path.read_bytes() != expected:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(expected)
            changed.append(relative)
    print(f"Restored {len(changed)} protected historical #253 publication(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
