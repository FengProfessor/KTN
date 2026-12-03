"""Shared pytest fixtures for KTN Live Prototype Backend."""

from __future__ import annotations

from pathlib import Path
from typing import Iterator

import pytest
from starlette.testclient import TestClient

from backend.app import create_app


@pytest.fixture()
def client(tmp_path: Path) -> Iterator[TestClient]:
    app = create_app()
    with TestClient(app) as tc:
        # Isolate TTS cache per test so cache hit/miss assertions are deterministic
        tc.app.state.runtime.tts_engine.cache_dir = tmp_path / "tts_cache"
        tc.app.state.runtime.tts_engine.cache_dir.mkdir(parents=True, exist_ok=True)
        yield tc
