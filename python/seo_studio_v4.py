"""SEO-Studio v4.0 Python Worker: GEO llms.txt, Ollama Probe & Bangla/Banglish NLP."""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

AI_CRAWLERS = (
    "GPTBot",
    "OAI-SearchBot",
    "ClaudeBot",
    "Google-Extended",
    "PerplexityBot",
    "Applebot-Extended",
)

BN_LATN_TO_BN: dict[str, str] = {
    "dhaka": "ঢাকা",
    "chittagong": "চট্টগ্রাম",
    "chattogram": "চট্টগ্রাম",
    "sylhet": "সিলেট",
    "coxsbazar": "কক্সবাজার",
    "cox-bazar": "কক্সবাজার",
    "sundarban": "সুন্দরবন",
    "hotel": "হোটেল",
    "resort": "রিসোর্ট",
    "booking": "বুকিং",
    "bhalo": "ভালো",
    "khabar": "খাবার",
    "dam": "দাম",
    "taka": "টাকা",
    "bangla": "বাংলা",
    "bangladesh": "বাংলাদেশ",
    "offer": "অফার",
}


def normalize_banglish_to_bengali(text: str) -> str:
    tokens = [t for t in re.split(r"[\s/_]+", text.lower().strip()) if t]
    return " ".join(BN_LATN_TO_BN.get(t, t) for t in tokens)


def analyze_bengali_readability(text: str) -> dict[str, Any]:
    words = [w for w in text.strip().split() if re.search(r"[\u0980-\u09FF]", w)]
    word_count = len(words)
    sentences = [s.strip() for s in re.split(r"[।!?]+", text) if s.strip()]
    sentence_count = max(len(sentences), 1)
    avg_words_per_sentence = word_count / sentence_count
    avg_chars_per_word = sum(len(w) for w in words) / word_count if word_count else 0.0
    conjuncts = len(re.findall(r"\u09CD", text))
    conjunct_density = conjuncts / word_count if word_count else 0.0

    raw_score = (
        100.0
        - max(0.0, avg_words_per_sentence - 14.0) * 2.2
        - max(0.0, avg_chars_per_word - 5.5) * 8.0
        - conjunct_density * 25.0
    )
    score = max(0, min(100, round(raw_score)))
    return {
        "wordCount": word_count,
        "sentenceCount": sentence_count,
        "avgWordsPerSentence": round(avg_words_per_sentence, 1),
        "avgCharsPerWord": round(avg_chars_per_word, 1),
        "conjunctDensity": round(conjunct_density, 2),
        "score": score,
        "provenance": "measured",
    }


def parse_ai_crawler_directives(robots_txt: str) -> list[dict[str, str]]:
    rules: dict[str, list[str]] = {}
    current_agents: list[str] = []
    for raw_line in robots_txt.splitlines():
        line = raw_line.split("#", 1)[0].strip()
        if not line or ":" not in line:
            continue
        key, val = line.split(":", 1)
        key = key.strip().lower()
        val = val.strip()
        if key == "user-agent":
            current_agents = [val.lower()]
        elif key == "disallow":
            for agent in current_agents:
                rules.setdefault(agent, []).append(val)

    output: list[dict[str, str]] = []
    for agent in AI_CRAWLERS:
        disallows = rules.get(agent.lower()) or rules.get("*")
        if disallows is None:
            status = "unspecified"
        elif any(d == "/" for d in disallows):
            status = "disallowed"
        else:
            status = "allowed"
        output.append({"agent": agent, "status": status, "provenance": "measured"})
    return output


def run_ollama_geo_probe(
    content_chunk: str,
    local_inference_consent: bool = False,
    model: str = "seo-studio:9b",
) -> dict[str, Any]:
    if not local_inference_consent:
        return {
            "extractabilityScore": None,
            "factsFound": [],
            "ambiguities": [],
            "model": model,
            "provenance": "unavailable",
            "reason": "local_inference_consent_disabled",
        }

    payload = json.dumps(
        {
            "model": model,
            "prompt": f"Extract verifiable facts and ambiguities as JSON:\n{content_chunk[:3000]}",
            "stream": False,
            "format": "json",
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        "http://localhost:11434/api/generate",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            parsed = json.loads(data.get("response", "{}"))
            return {
                "extractabilityScore": parsed.get("extractabilityScore", 50),
                "factsFound": parsed.get("factsFound", [])[:10],
                "ambiguities": parsed.get("ambiguities", [])[:10],
                "model": data.get("model", model),
                "provenance": "estimated",
            }
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        return {
            "extractabilityScore": None,
            "factsFound": [],
            "ambiguities": [],
            "model": model,
            "provenance": "unavailable",
            "reason": "ollama_offline",
        }
