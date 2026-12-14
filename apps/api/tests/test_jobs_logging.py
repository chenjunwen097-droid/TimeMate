"""Jobs entrypoint must configure logging so purge/retention counts are visible.

Regression: app.jobs main() never configured logging, so logger.info report
lines (couples_purged etc.) were swallowed in production and the first
purge run's cleanup counts could not be confirmed.
"""

import logging
import sys

import pytest
from app import jobs, observability


def test_jobs_main_emits_info_report_to_stderr(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    # Simulate a fresh process: no logging configured yet.
    monkeypatch.setattr(observability, "_configured", False)
    root = logging.getLogger()
    saved_handlers = root.handlers[:]
    saved_level = root.level
    root.handlers = []
    root.setLevel(logging.WARNING)
    try:

        def fake_purge() -> None:
            jobs.logger.info("Couple retention purge completed: couples_purged=3")

        monkeypatch.setattr(jobs, "run_couple_retention_purge", fake_purge)
        monkeypatch.setattr(sys, "argv", ["app.jobs", "--job", "purge"])

        jobs.main()

        captured = capsys.readouterr()
        assert "couples_purged=3" in captured.err
    finally:
        root.handlers = saved_handlers
        root.setLevel(saved_level)
        observability._configured = False
