"""CLI runner for KTN TikTok Live 4-Tier E2E Test Suite (100% .gitignore-clean)."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

E2E_DIR = Path(__file__).resolve().parent
DEFAULT_BASETEMP = Path(
    r"C:\Users\tapho\.gemini\antigravity\scratch\teamwork_tmp\e2e_basetemp"
)
DEFAULT_REPORT = E2E_DIR / "artifacts" / "e2e_report.json"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run KTN TikTok Live 4-Tier E2E Test Suite"
    )
    parser.add_argument(
        "--tier",
        choices=["1", "2", "3", "4", "all"],
        default="all",
        help="Tier to execute (1, 2, 3, 4, or all). Default: all",
    )
    parser.add_argument(
        "--mock",
        "--self-check",
        dest="use_mock",
        action="store_true",
        help="Opt-in ephemeral mock docs + ASGI contract server (pre-M1..M4 check)",
    )
    parser.add_argument(
        "--autostart",
        action="store_true",
        help="Auto-start live backend (8000) and frontend (5174) if not already running",
    )
    parser.add_argument("--backend-url", default=None, help="Override backend URL")
    parser.add_argument("--frontend-url", default=None, help="Override frontend URL")
    parser.add_argument("--docs-dir", default=None, help="Override docs/tiktok-live directory")
    parser.add_argument(
        "--report",
        default=str(DEFAULT_REPORT),
        help="Output JSON report path (default artifacts/e2e_report.json)",
    )
    parser.add_argument(
        "--basetemp",
        default=str(DEFAULT_BASETEMP),
        help="Pytest --basetemp directory inside teamwork_tmp (auto-cleaned)",
    )
    parser.add_argument(
        "--keep-basetemp",
        action="store_true",
        help="Keep pytest basetemp directory after run",
    )
    parser.add_argument(
        "-k",
        dest="keyword_expr",
        default=None,
        help="Optional pytest -k filter expression",
    )
    args = parser.parse_args(argv)

    basetemp_path = Path(args.basetemp)
    if basetemp_path.exists():
        shutil.rmtree(basetemp_path, ignore_errors=True)
    basetemp_path.parent.mkdir(parents=True, exist_ok=True)

    report_path = Path(args.report)
    report_path.parent.mkdir(parents=True, exist_ok=True)

    cmd = [
        sys.executable,
        "-m",
        "pytest",
        str(E2E_DIR),
        "--tier",
        args.tier,
        "--target",
        "mock" if args.use_mock else "live",
        "--basetemp",
        str(basetemp_path),
        "--report-json",
        str(report_path),
    ]
    if args.autostart:
        cmd.append("--autostart")
    if args.backend_url:
        cmd.extend(["--backend-url", args.backend_url])
    if args.frontend_url:
        cmd.extend(["--frontend-url", args.frontend_url])
    if args.docs_dir:
        cmd.extend(["--docs-dir", args.docs_dir])
    if args.keyword_expr:
        cmd.extend(["-k", args.keyword_expr])

    print(f"[KTN-E2E] Executing: {' '.join(cmd)}")
    try:
        proc = subprocess.run(cmd, cwd=str(E2E_DIR.parent.parent.parent.parent))
        print(f"[KTN-E2E] Report written to: {report_path}")
        return int(proc.returncode)
    finally:
        if not args.keep_basetemp and basetemp_path.exists():
            shutil.rmtree(basetemp_path, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
