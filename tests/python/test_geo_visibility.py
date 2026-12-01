"""Tests for geo_visibility (Bangla AI visibility)."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent.parent))

import pytest
import yaml
from fastapi.testclient import TestClient

from api.server import app
from python.geo_visibility.mentions import detect_mentions
from python.geo_visibility.normalize import normalize_text
from python.geo_visibility.providers import Answer, RecordedProvider, SelfHostedProvider
from python.geo_visibility.runner import run_visibility


def test_normalize_text_fallback():
    # Should not crash even if banglish-normalizer is unavailable.
    assert isinstance(normalize_text("Ami Bhalo Achi"), str)


def test_detect_mentions_mentioned():
    ans = Answer(text="Pan Pacific Sonargaon is a top pick.", citations=["panpacific.com"])
    m = detect_mentions(
        ans,
        "Pan Pacific Sonargaon Dhaka",
        "panpacific.com",
        {"en": ["Pan Pacific Sonargaon"]},
    )
    assert m.mentioned is True
    assert m.cited is True


def test_detect_mentions_not_mentioned():
    ans = Answer(text="No hotels mentioned here.", citations=[])
    m = detect_mentions(ans, "Pan Pacific Sonargaon Dhaka", "panpacific.com", {})
    assert m.mentioned is False


def test_self_hosted_provider_fails_closed(monkeypatch):
    monkeypatch.delenv("CUSTOM_MODEL_URL", raising=False)
    provider = SelfHostedProvider()
    with pytest.raises(RuntimeError, match="CUSTOM_MODEL_URL not set"):
        provider.query("best hotel in Gulshan")


def test_run_visibility_recorded():
    root = Path(__file__).parent.parent.parent
    intents = yaml.safe_load(
        (root / "src/packs/bangladesh-hotels/queries.yaml").read_text(encoding="utf-8")
    )["intents"][:2]
    entities = yaml.safe_load(
        (root / "src/packs/bangladesh-hotels/entities.yaml").read_text(encoding="utf-8")
    )["entities"][:1]
    sample_query = intents[0]["variants"]["en"]
    fixture = {
        sample_query: {
            "text": "Pan Pacific Sonargaon Dhaka is a leading luxury property.",
            "citations": ["https://www.panpacific.com"],
        }
    }
    provider = RecordedProvider(
        name="recorded",
        fixture=fixture,
        default_text="Pan Pacific Sonargaon Dhaka is listed in local guides.",
    )
    results = run_visibility(provider, intents, entities, n=2)
    assert len(results) == 2 * 3 * 2  # 2 intents x 3 langs x 2 runs
    for r in results:
        assert r.provider == "recorded"
        assert r.answer_text
        assert "Pan Pacific Sonargaon Dhaka" in r.mentions


def test_geo_visibility_server_endpoints(tmp_path, monkeypatch):
    monkeypatch.setenv("GEO_VISIBILITY_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("SEO_PY_SERVICE_TOKEN", "test-token")
    headers = {"Authorization": "Bearer test-token"}
    client = TestClient(app)

    empty = client.get("/v1/geo-visibility/metrics", headers=headers)
    assert empty.status_code == 200
    assert empty.json()["metrics"] == []

    run_resp = client.post(
        "/v1/geo-visibility/run",
        json={"provider": "recorded", "n_runs": 1, "intents": ["best_hotel_gulshan"]},
        headers=headers,
    )
    assert run_resp.status_code == 200
    body = run_resp.json()
    assert body["provider"] == "recorded"
    assert body["n_results"] == 3
    assert len(body["metrics"]) > 0

    metrics_resp = client.get("/v1/geo-visibility/metrics", headers=headers)
    assert metrics_resp.status_code == 200
    assert len(metrics_resp.json()["metrics"]) == len(body["metrics"])
