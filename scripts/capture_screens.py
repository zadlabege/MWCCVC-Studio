#!/usr/bin/env python3
"""Capture paper-quality screenshots of every MWCCVC Studio page.

Usage:
    python3 scripts/capture_screens.py [--url http://localhost:8090] [--theme dark|light]

Outputs:
    /home/ege/ccvc/screenshots/<theme>/<page>.png
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright


PAGES = [
    ("overview", None),
    ("solver", None),
    ("bench", None),
    ("dataset", None),
    ("preset", None),
    ("density", None),
    ("docs", None),
]


def warm_localStorage(page, theme: str) -> None:
    """Set theme + persistent UI prefs via localStorage so screenshots are
    deterministic across runs."""
    page.evaluate(
        """({theme}) => {
            localStorage.setItem('ccvc-theme', theme);
            localStorage.setItem('ccvc.activeView', 'overview');
            localStorage.setItem('ccvc.benchSplit', '50');
            localStorage.setItem('ccvc.solverAside', '232');
            localStorage.setItem('ccvc.solverDrawer', '192');
            localStorage.setItem('ccvc.solverDrawerCollapsed', '0');
        }""",
        {"theme": theme},
    )


def capture(url: str, theme: str, viewport: tuple[int, int], out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    width, height = viewport
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])
        context = browser.new_context(
            viewport={"width": width, "height": height},
            device_scale_factor=2,  # retina-quality PNGs
            color_scheme=theme,
        )
        page = context.new_page()

        # First load to seed localStorage, then reload to apply
        page.goto(url, wait_until="networkidle", timeout=30_000)
        warm_localStorage(page, theme)

        for view, _ in PAGES:
            page.evaluate(
                "(v) => localStorage.setItem('ccvc.activeView', v)",
                view,
            )
            page.goto(url, wait_until="networkidle", timeout=30_000)
            time.sleep(0.6)  # let any post-load animations settle
            target = out_dir / f"{view}.png"
            page.screenshot(path=str(target), full_page=False)
            print(f"  · {view:<10} → {target}")

        browser.close()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://localhost:8090")
    parser.add_argument("--theme", choices=("dark", "light", "both"), default="both")
    parser.add_argument("--viewport", default="1600x1000")
    parser.add_argument(
        "--out",
        default="/home/ege/ccvc/screenshots",
        help="output root directory (theme subdirs created underneath)",
    )
    args = parser.parse_args()

    w, h = (int(x) for x in args.viewport.split("x"))
    out_root = Path(args.out)

    themes = ["dark", "light"] if args.theme == "both" else [args.theme]
    for theme in themes:
        print(f"[capture] theme={theme} viewport={w}x{h} url={args.url}")
        capture(args.url, theme, (w, h), out_root / theme)

    print(f"\nDone. Files saved under {out_root}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
