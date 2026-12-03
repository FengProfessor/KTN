"""Pytest configuration, CLI options, strict live-first fixtures, and opt-in --target mock / --self-check."""

from __future__ import annotations

import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import urlparse

import httpx
import pytest
from playwright.sync_api import sync_playwright

E2E_DIR = Path(__file__).resolve().parent
PROTOTYPE_DIR_DEFAULT = E2E_DIR.parent.parent
REPO_ROOT = PROTOTYPE_DIR_DEFAULT.parent.parent
DOCS_DIR_DEFAULT = REPO_ROOT / "docs" / "tiktok-live"
ARTIFACTS_DIR_DEFAULT = E2E_DIR / "artifacts"

if str(E2E_DIR) not in sys.path:
    sys.path.insert(0, str(E2E_DIR))

from helpers.contracts import AI_COOLDOWN_SPACING_SEC  # noqa: E402
from helpers.layout_gates import RuntimeErrorCollector, attach_runtime_listeners  # noqa: E402
from helpers.mock_fixtures import (  # noqa: E402
    write_compliant_mock_docs,
    write_compliant_mock_prototype_meta,
)
from helpers.mock_server import MockLiveServer  # noqa: E402

_REPORT_RECORDS: list[dict[str, Any]] = []
_SESSION_START_TS: float = 0.0
_LAST_AUTO_REPLY_TS: float = 0.0


def pytest_addoption(parser: pytest.Parser) -> None:
    group = parser.getgroup("ktn-e2e", "KTN TikTok Live 4-Tier E2E options")
    group.addoption(
        "--tier",
        action="store",
        default=None,
        choices=["1", "2", "3", "4", "all"],
        help="Filter E2E tests by tier (1, 2, 3, 4, or all)",
    )
    group.addoption(
        "--target",
        action="store",
        default="live",
        choices=["live", "mock"],
        help="Execution target: 'live' (default, fails loudly if missing) or 'mock' (opt-in)",
    )
    group.addoption(
        "--self-check",
        action="store_true",
        default=False,
        help="Alias for --target mock (runs against ephemeral contract server & mock docs)",
    )
    group.addoption(
        "--backend-url",
        action="store",
        default=os.environ.get("KTN_E2E_API_URL", "http://127.0.0.1:8000"),
        help="Live R4 backend URL (default http://127.0.0.1:8000)",
    )
    group.addoption(
        "--frontend-url",
        action="store",
        default=os.environ.get("KTN_E2E_UI_URL", "http://127.0.0.1:5174"),
        help="Live R4 frontend URL (default http://127.0.0.1:5174)",
    )
    group.addoption(
        "--docs-dir",
        action="store",
        default=os.environ.get("KTN_DOCS_DIR", str(DOCS_DIR_DEFAULT)),
        help="Path to R1-R3 markdown deliverables (default docs/tiktok-live/)",
    )
    group.addoption(
        "--prototype-dir",
        action="store",
        default=str(PROTOTYPE_DIR_DEFAULT),
        help="Path to apps/ktn-live-prototype directory",
    )
    group.addoption(
        "--autostart",
        action="store_true",
        default=False,
        help="In live mode, auto-start backend (8000) & frontend (5174) if not already listening",
    )
    group.addoption(
        "--artifacts-dir",
        action="store",
        default=str(ARTIFACTS_DIR_DEFAULT),
        help="Directory for screenshots and e2e_report.json",
    )
    group.addoption(
        "--report-json",
        action="store",
        default=os.environ.get("KTN_E2E_REPORT_PATH", ""),
        help="Optional output path for JSON summary report (e.g. artifacts/e2e_report.json)",
    )


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    tier_opt = config.getoption("--tier")
    if not tier_opt:
        return
    if tier_opt == "all":
        allowed = {"tier1", "tier2", "tier3", "tier4"}
    else:
        allowed = {f"tier{tier_opt}"}
    selected: list[pytest.Item] = []
    deselected: list[pytest.Item] = []
    for item in items:
        item_markers = {m.name for m in item.iter_markers()}
        if item_markers & allowed:
            selected.append(item)
        else:
            deselected.append(item)
    if deselected:
        config.hook.pytest_deselected(items=deselected)
    items[:] = selected


def pytest_sessionstart(session: pytest.Session) -> None:
    global _SESSION_START_TS
    _REPORT_RECORDS.clear()
    _SESSION_START_TS = time.monotonic()


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item: pytest.Item, call: pytest.CallInfo[Any]) -> Iterator[None]:
    outcome = yield
    rep = outcome.get_result()
    if rep.when == "call" or (rep.when == "setup" and rep.failed):
        markers = sorted(m.name for m in item.iter_markers() if m.name in {"tier1", "tier2", "tier3", "tier4", "selfcheck", "r1", "r2", "r3", "r4"})
        _REPORT_RECORDS.append(
            {
                "nodeid": item.nodeid,
                "name": item.name,
                "outcome": rep.outcome,
                "duration_sec": round(float(rep.duration), 4),
                "markers": markers,
                "error": str(rep.longrepr)[:600] if rep.failed else None,
            }
        )


def pytest_sessionfinish(session: pytest.Session, exitstatus: int) -> None:
    report_path_str = session.config.getoption("--report-json")
    if not report_path_str:
        return
    report_path = Path(report_path_str)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    tier_summary: dict[str, dict[str, int]] = {}
    for rec in _REPORT_RECORDS:
        tier_key = next((m for m in rec["markers"] if m.startswith("tier") or m == "selfcheck"), "other")
        bucket = tier_summary.setdefault(tier_key, {"total": 0, "passed": 0, "failed": 0, "skipped": 0})
        bucket["total"] += 1
        if rec["outcome"] == "passed":
            bucket["passed"] += 1
        elif rec["outcome"] == "failed":
            bucket["failed"] += 1
        elif rec["outcome"] == "skipped":
            bucket["skipped"] += 1

    payload = {
        "timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "target": "mock" if (session.config.getoption("--target") == "mock" or session.config.getoption("--self-check")) else "live",
        "tier_filter": session.config.getoption("--tier") or "custom",
        "exit_status": int(exitstatus),
        "duration_sec": round(time.monotonic() - _SESSION_START_TS, 3),
        "total": len(_REPORT_RECORDS),
        "passed": sum(1 for r in _REPORT_RECORDS if r["outcome"] == "passed"),
        "failed": sum(1 for r in _REPORT_RECORDS if r["outcome"] == "failed"),
        "skipped": sum(1 for r in _REPORT_RECORDS if r["outcome"] == "skipped"),
        "tiers": tier_summary,
        "tests": _REPORT_RECORDS,
    }
    report_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")


def _is_port_open(host: str, port: int, timeout: float = 0.5) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def _http_ready(url: str, timeout: float = 1.0) -> bool:
    try:
        r = httpx.get(url, timeout=timeout)
        return r.status_code < 500
    except Exception:
        return False


@pytest.fixture(scope="session")
def e2e_target(request: pytest.FixtureRequest) -> str:
    if request.config.getoption("--self-check") or request.config.getoption("--target") == "mock":
        return "mock"
    return "live"


@pytest.fixture(scope="session")
def artifacts_dir(request: pytest.FixtureRequest) -> Path:
    path = Path(request.config.getoption("--artifacts-dir"))
    path.mkdir(parents=True, exist_ok=True)
    return path


@pytest.fixture(scope="session")
def mock_runtime(
    e2e_target: str, tmp_path_factory: pytest.TempPathFactory
) -> Iterator[dict[str, Any] | None]:
    """Starts ephemeral mock docs, prototype meta, and ASGI contract server ONLY when e2e_target == 'mock'."""
    if e2e_target != "mock":
        yield None
        return
    base = tmp_path_factory.mktemp("ktn_mock_env")
    docs_dir = write_compliant_mock_docs(base / "docs_tiktok_live")
    proto_dir = write_compliant_mock_prototype_meta(base / "ktn_live_prototype")
    srv = MockLiveServer().start()
    try:
        yield {
            "docs_dir": docs_dir,
            "prototype_dir": proto_dir,
            "server": srv,
            "backend_url": srv.base_url,
            "frontend_url": srv.base_url,
        }
    finally:
        srv.stop()


@pytest.fixture(scope="session")
def docs_dir(request: pytest.FixtureRequest, e2e_target: str, mock_runtime: dict[str, Any] | None) -> Path:
    if e2e_target == "mock":
        assert mock_runtime is not None
        return Path(mock_runtime["docs_dir"])
    live_docs = Path(request.config.getoption("--docs-dir"))
    if not live_docs.exists():
        pytest.fail(
            f"[LIVE TARGET MISSING] Required R1-R3 docs directory not found: {live_docs}. "
            "Never silently falling back to mocks. Pass --target mock or --self-check explicitly for mock mode."
        )
    return live_docs


@pytest.fixture(scope="session")
def prototype_dir(
    request: pytest.FixtureRequest, e2e_target: str, mock_runtime: dict[str, Any] | None
) -> Path:
    if e2e_target == "mock":
        assert mock_runtime is not None
        return Path(mock_runtime["prototype_dir"])
    live_proto = Path(request.config.getoption("--prototype-dir"))
    if not live_proto.exists():
        pytest.fail(f"[LIVE TARGET MISSING] Prototype directory not found: {live_proto}")
    return live_proto


def _read_log_tail(log_path: Path | None, max_chars: int = 1600) -> str:
    if not log_path or not log_path.exists():
        return ""
    try:
        content = log_path.read_text(encoding="utf-8", errors="replace").strip()
        return content[-max_chars:] if len(content) > max_chars else content
    except OSError:
        return ""


@pytest.fixture(scope="session")
def live_services(
    request: pytest.FixtureRequest,
    e2e_target: str,
    mock_runtime: dict[str, Any] | None,
    tmp_path_factory: pytest.TempPathFactory,
) -> Iterator[dict[str, str]]:
    if e2e_target == "mock":
        assert mock_runtime is not None
        yield {
            "backend_url": str(mock_runtime["backend_url"]),
            "frontend_url": str(mock_runtime["frontend_url"]),
        }
        return

    backend_url = str(request.config.getoption("--backend-url")).rstrip("/")
    frontend_url = str(request.config.getoption("--frontend-url")).rstrip("/")
    autostart = bool(request.config.getoption("--autostart"))
    proto_dir = Path(request.config.getoption("--prototype-dir"))
    procs: list[subprocess.Popen[Any]] = []
    log_handles: list[Any] = []
    p_back: subprocess.Popen[Any] | None = None
    p_front: subprocess.Popen[Any] | None = None
    back_log_path: Path | None = None
    front_log_path: Path | None = None

    try:
        if autostart:
            log_dir = tmp_path_factory.mktemp("ktn_autostart_logs")
            backend_dir = proto_dir / "backend"
            frontend_dir = proto_dir / "frontend"
            backend_port = str(urlparse(backend_url).port or 8000)
            frontend_port = str(urlparse(frontend_url).port or 5174)
            popen_kwargs: dict[str, Any] = (
                {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP}
                if os.name == "nt"
                else {"start_new_session": True}
            )

            if not _http_ready(f"{backend_url}/api/health"):
                if not backend_dir.exists():
                    pytest.fail(
                        f"[AUTOSTART FAILED] Backend directory missing: {backend_dir}. Cannot start live backend."
                    )
                if (proto_dir / "backend" / "app.py").exists():
                    backend_cmd = [
                        sys.executable,
                        "-m",
                        "uvicorn",
                        "backend.app:app",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        backend_port,
                    ]
                    backend_cwd = proto_dir
                elif (backend_dir / "main.py").exists():
                    backend_cmd = [
                        sys.executable,
                        "-m",
                        "uvicorn",
                        "main:app",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        backend_port,
                    ]
                    backend_cwd = backend_dir
                else:
                    pytest.fail(
                        f"[AUTOSTART FAILED] Neither {proto_dir / 'backend' / 'app.py'} nor {backend_dir / 'main.py'} exists."
                    )
                back_log_path = log_dir / "backend.log"
                back_fh = back_log_path.open("w", encoding="utf-8", errors="replace")
                log_handles.append(back_fh)
                p_back = subprocess.Popen(
                    backend_cmd,
                    cwd=str(backend_cwd),
                    stdout=back_fh,
                    stderr=subprocess.STDOUT,
                    **popen_kwargs,
                )
                procs.append(p_back)

            if not _http_ready(frontend_url):
                if not frontend_dir.exists():
                    pytest.fail(
                        f"[AUTOSTART FAILED] Frontend directory missing: {frontend_dir}. Cannot start live frontend."
                    )
                vite_bin = frontend_dir / "node_modules" / "vite" / "bin" / "vite.js"
                node_exe = shutil.which("node")
                if node_exe and vite_bin.exists():
                    front_cmd = [
                        node_exe,
                        str(vite_bin),
                        "--host",
                        "127.0.0.1",
                        "--port",
                        frontend_port,
                        "--strictPort",
                    ]
                else:
                    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
                    front_cmd = [
                        npm_cmd,
                        "run",
                        "dev",
                        "--",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        frontend_port,
                    ]
                front_log_path = log_dir / "frontend.log"
                front_fh = front_log_path.open("w", encoding="utf-8", errors="replace")
                log_handles.append(front_fh)
                p_front = subprocess.Popen(
                    front_cmd,
                    cwd=str(frontend_dir),
                    stdout=front_fh,
                    stderr=subprocess.STDOUT,
                    **popen_kwargs,
                )
                procs.append(p_front)

            deadline = time.monotonic() + 30.0
            while time.monotonic() < deadline:
                if (p_back is not None and p_back.poll() is not None) or (
                    p_front is not None and p_front.poll() is not None
                ):
                    break
                if _http_ready(f"{backend_url}/api/health") and _http_ready(frontend_url):
                    break
                time.sleep(0.4)

            for fh in log_handles:
                try:
                    fh.flush()
                except Exception:
                    pass

            back_ok = _http_ready(f"{backend_url}/api/health")
            front_ok = _http_ready(frontend_url)
            back_rc = p_back.poll() if p_back is not None else None
            front_rc = p_front.poll() if p_front is not None else None

            if back_rc is not None or front_rc is not None or not (back_ok and front_ok):
                diag_parts: list[str] = [
                    f"backend_ready={back_ok} (exit={back_rc})",
                    f"frontend_ready={front_ok} (exit={front_rc})",
                ]
                back_tail = _read_log_tail(back_log_path)
                if back_tail:
                    diag_parts.append(f"backend_log_tail:\n{back_tail}")
                front_tail = _read_log_tail(front_log_path)
                if front_tail:
                    diag_parts.append(f"frontend_log_tail:\n{front_tail}")
                pytest.fail("[AUTOSTART FAILED] " + " | ".join(diag_parts))

        yield {"backend_url": backend_url, "frontend_url": frontend_url}
    finally:
        for p in reversed(procs):
            try:
                if p.poll() is None:
                    if os.name == "nt":
                        subprocess.run(
                            ["taskkill", "/PID", str(p.pid), "/T", "/F"],
                            stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL,
                            check=False,
                        )
                        p.wait(timeout=5)
                    else:
                        try:
                            os.killpg(os.getpgid(p.pid), signal.SIGTERM)
                        except ProcessLookupError:
                            pass
                        try:
                            p.wait(timeout=5)
                        except subprocess.TimeoutExpired:
                            try:
                                os.killpg(os.getpgid(p.pid), signal.SIGKILL)
                            except ProcessLookupError:
                                p.kill()
                            p.wait(timeout=2)
                else:
                    p.wait(timeout=1)
            except Exception:
                try:
                    p.kill()
                    p.wait(timeout=2)
                except Exception:
                    pass
        for fh in log_handles:
            try:
                fh.close()
            except Exception:
                pass


@pytest.fixture(scope="session")
def backend_url(live_services: dict[str, str]) -> str:
    return live_services["backend_url"]


@pytest.fixture(scope="session")
def frontend_url(live_services: dict[str, str]) -> str:
    return live_services["frontend_url"]


@pytest.fixture(scope="session")
def ws_backend_url(backend_url: str) -> str:
    return backend_url.replace("http://", "ws://").replace("https://", "wss://") + "/ws/live"


@pytest.fixture(scope="session")
def ws_frontend_url(frontend_url: str) -> str:
    return frontend_url.replace("http://", "ws://").replace("https://", "wss://") + "/ws/live"


@pytest.fixture()
def api_client(backend_url: str) -> Iterator[httpx.Client]:
    with httpx.Client(base_url=backend_url, timeout=10.0) as client:
        yield client


@pytest.fixture()
def clean_r4_mode(api_client: httpx.Client, e2e_target: str, mock_runtime: dict[str, Any] | None) -> Iterator[None]:
    """Reset mode (and full mock state in mock target) so R4 tests remain independent."""
    global _LAST_AUTO_REPLY_TS
    if e2e_target == "mock" and mock_runtime is not None:
        mock_runtime["server"].reset_state()
        yield
        return

    if _LAST_AUTO_REPLY_TS > 0:
        elapsed = time.monotonic() - _LAST_AUTO_REPLY_TS
        if elapsed < AI_COOLDOWN_SPACING_SEC:
            time.sleep(AI_COOLDOWN_SPACING_SEC - elapsed)

    before_replies = 0
    try:
        st_before = api_client.get("/api/state").json()
        before_replies = int(st_before.get("metrics", {}).get("ai_replies_count", 0))
    except Exception:
        pass

    r = api_client.post(
        "/api/mode",
        json={
            "host_mode": "semi_ai",
            "audience_mode": "parent",
            "auto_moderate": False,
            "tts_mode": "offline",
            "source_mode": "simulator",
        },
    )
    assert r.status_code == 200, f"Failed to reset live R4 mode: {r.status_code} {r.text}"
    try:
        st_clean = api_client.get("/api/state").json()
        for item in st_clean.get("moderation_queue", []):
            item_id = item.get("id")
            if item_id:
                api_client.post(
                    f"/api/moderation/{item_id}/decision",
                    json={"action": "reject"},
                )
    except Exception:
        pass
    try:
        yield
    finally:
        try:
            st_after = api_client.get("/api/state").json()
            after_replies = int(st_after.get("metrics", {}).get("ai_replies_count", 0))
            after_host = st_after.get("config", {}).get("host_mode")
            if after_host == "full_ai" or after_replies > before_replies:
                _LAST_AUTO_REPLY_TS = time.monotonic()
            api_client.post(
                "/api/mode",
                json={
                    "host_mode": "semi_ai",
                    "audience_mode": "parent",
                    "auto_moderate": False,
                    "tts_mode": "offline",
                    "source_mode": "simulator",
                },
            )
        except Exception:
            pass


@pytest.fixture(scope="session")
def browser_engine() -> Iterator[Any]:
    pw = sync_playwright().start()
    browser = pw.chromium.launch(headless=True)
    try:
        yield browser
    finally:
        browser.close()
        pw.stop()


@pytest.fixture()
def make_page(browser_engine: Any) -> Iterator[Any]:
    contexts: list[Any] = []

    def _factory(
        width: int = 390, height: int = 844, has_touch: bool | None = None
    ) -> tuple[Any, RuntimeErrorCollector]:
        touch = (width <= 480) if has_touch is None else has_touch
        ctx = browser_engine.new_context(
            viewport={"width": width, "height": height},
            has_touch=touch,
        )
        contexts.append(ctx)
        page = ctx.new_page()
        collector = attach_runtime_listeners(page)
        return page, collector

    yield _factory

    for ctx in contexts:
        ctx.close()
