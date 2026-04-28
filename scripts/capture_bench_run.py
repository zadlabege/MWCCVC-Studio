#!/usr/bin/env python3
"""Drive the Bench page through a complete Single-instance run on a small
n=10 instance and capture a paper-quality screenshot of the result.

Usage:
    python3 scripts/capture_bench_run.py [--theme light] [--n 10]
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright


def warm_state(page, theme: str) -> None:
    page.evaluate(
        """({theme}) => {
            localStorage.setItem('ccvc-theme', theme);
            localStorage.setItem('ccvc.activeView', 'bench');
            localStorage.setItem('ccvc.benchSplit', '50');
        }""",
        {"theme": theme},
    )


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://localhost:8090")
    parser.add_argument("--theme", choices=("dark", "light"), default="light")
    parser.add_argument("--n", type=int, default=10, help="vertex count to filter (e.g. 10, 15)")
    parser.add_argument("--viewport", default="1600x1000")
    parser.add_argument("--out", default="/home/ege/ccvc/screenshots")
    args = parser.parse_args()

    w, h = (int(x) for x in args.viewport.split("x"))
    out_dir = Path(args.out) / args.theme
    out_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])
        context = browser.new_context(
            viewport={"width": w, "height": h},
            device_scale_factor=2,
            color_scheme=args.theme,
        )
        page = context.new_page()

        page.goto(args.url, wait_until="networkidle", timeout=30_000)
        warm_state(page, args.theme)
        page.goto(args.url, wait_until="networkidle", timeout=30_000)
        time.sleep(0.5)

        # 1) Mode picker: click the "Single instance" card by role=button
        single_card = page.locator('[role="button"]', has_text="Single instance").first
        single_card.click()
        time.sleep(0.8)

        # debug: capture state after mode pick so we can see what's there
        debug = out_dir / f"_debug_after_mode.png"
        page.screenshot(path=str(debug), full_page=False)

        # 2) Filter dataset to n=10
        filter_input = page.locator('input[placeholder*="filter"]').first
        filter_input.fill(f"n{args.n}_")
        time.sleep(1.0)

        # Explicitly select the first option to avoid the React auto-select race
        select = page.locator("select").nth(0)
        # The first <select> on the page is the dataset picker (above the
        # baseline toggles). Pick the first concrete option.
        first_value = select.evaluate(
            "(el) => { const opt = [...el.options].find(o => o.value); return opt ? opt.value : ''; }",
        )
        if first_value:
            select.select_option(first_value)
            time.sleep(0.4)
            print(f"  · selected dataset = {first_value}")

        # 3) Take a 'config + before-run' shot
        before = out_dir / f"bench_n{args.n}_config.png"
        page.screenshot(path=str(before), full_page=False)
        print(f"  · before-run → {before}")

        # 4) Click Run via partial text match (the arrow may render as different glyph)
        run_btn = page.locator(
            "button.btn-primary",
            has_text="Run single instance",
        ).first
        run_btn.scroll_into_view_if_needed()
        run_btn.click()

        # Wait for the network response (POST /api/bench/run-single)
        try:
            page.wait_for_response(
                lambda r: "/api/bench/run-single" in r.url and r.status == 200,
                timeout=120_000,
            )
        except Exception:
            print("  · run did not finish within 120 s, capturing anyway", file=sys.stderr)

        # Wait briefly for charts to render
        time.sleep(1.5)

        # 5) After-run viewport shot
        after = out_dir / f"bench_n{args.n}_result.png"
        page.screenshot(path=str(after), full_page=False)
        print(f"  · after-run  → {after}")

        # 6) Also a full-page (scrolled) shot so the breakdown + ranking strip
        #    are visible in one image
        full = out_dir / f"bench_n{args.n}_result_full.png"
        page.screenshot(path=str(full), full_page=True)
        print(f"  · full-page  → {full}")

        browser.close()

    print(f"\nDone. Files saved under {out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
