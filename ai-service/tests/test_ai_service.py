import base64
from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.providers.base import (
    AIProvider,
    ProviderMalformedResponseError,
    ProviderRawExtraction,
    ProviderTransportError,
)
from app.schemas import (
    ClarificationAnswerInput,
    ClarifyRequest,
    CurrentExtractionState,
    FieldEvidence,
    IdentifyRequest,
)
from app.service import clarify_component, identify_component

# Minimal valid 1x1 PNG binary
VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
    b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)
VALID_PNG_B64 = base64.b64encode(VALID_PNG_BYTES).decode("ascii")

# Minimal valid JPEG SOI + EOI
VALID_JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
VALID_JPEG_B64 = base64.b64encode(VALID_JPEG_BYTES).decode("ascii")

# Minimal valid RIFF...WEBP header
VALID_WEBP_BYTES = b"RIFF\x1a\x00\x00\x00WEBPVP8 \x0e\x00\x00\x000\x01\x00\x9d\x01*\x01\x00\x01\x00\x02\x004\x00"
VALID_WEBP_B64 = base64.b64encode(VALID_WEBP_BYTES).decode("ascii")


class MockSuccessGeminiProvider(AIProvider):
    provider_name = "gemini"
    model_name = "gemini-2.5-flash"

    async def extract(self, **kwargs):
        return ProviderRawExtraction(
            component_name="CNC Spindle Bearing",
            category="Bearing",
            manufacturer="SKF",
            part_number="6205",
            quantity=2,
            extracted_specifications={"application": "CNC spindle"},
            confidence=0.84,
            evidence=[
                FieldEvidence(
                    field="manufacturer",
                    value="SKF",
                    source="VISUAL_EXTRACTION",
                    confidence=0.91,
                    rationale="Read 'SKF 6205' marking from component photo.",
                )
            ],
            alternative_candidates=[],
            clarification_questions=[],
        )


class MockTransportErrorProvider(AIProvider):
    provider_name = "gemini"
    model_name = "gemini-2.5-flash"

    async def extract(self, **kwargs):
        raise ProviderTransportError("Gemini transport failure: upstream 503")


class MockMalformedProvider(AIProvider):
    provider_name = "gemini"
    model_name = "gemini-2.5-flash"

    async def extract(self, **kwargs):
        raise ProviderMalformedResponseError("Gemini output failed schema validation")


def test_health_endpoint(monkeypatch):
    monkeypatch.delenv("AI_PROVIDER_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "tether-ai-service"
    assert body["provider"] == "gemini"
    assert body["api_key_configured"] is False


def test_identify_fallback_without_api_key_extracts_explicit_fields_and_missing_suffix(monkeypatch):
    monkeypatch.delenv("AI_PROVIDER_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    client = TestClient(app)

    res = client.post(
        "/identify",
        json={
            "description": (
                "Our CNC machine spindle bearing has failed. "
                "The marking appears to be SKF 6205. "
                "We urgently need two replacement bearings."
            )
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["identification_source"] == "RULE_BASED"
    assert data["provider_status"] == "missing_api_key"
    assert data["category"] == "Bearing"
    assert data["manufacturer"] == "SKF"
    assert data["part_number"] == "6205"
    assert data["quantity"] == 2
    assert data["confidence"] > 0.5
    # Base number 6205 without seal/clearance suffix should trigger suffix & dimension clarification
    question_fields = {q["field"] for q in data["clarification_questions"]}
    assert "specifications.seal_or_suffix" in question_fields
    assert any("suffix" in m.lower() for m in data["missing_specifications"])


def test_identify_never_invents_part_number_when_unknown(monkeypatch):
    monkeypatch.delenv("AI_PROVIDER_API_KEY", raising=False)
    client = TestClient(app)

    res = client.post(
        "/identify",
        json={
            "description": "Our hydraulic clamping valve on the fixture power pack stopped shifting. Need 1 unit."
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["category"] == "Valve"
    assert data["manufacturer"] is None
    assert data["part_number"] is None
    assert data["quantity"] == 1
    q_fields = {q["field"] for q in data["clarification_questions"]}
    assert "specifications.coil_voltage" in q_fields
    assert "specifications.function" in q_fields


def test_clarify_updates_specs_preserves_prior_fields_and_skips_answered_questions(monkeypatch):
    monkeypatch.delenv("AI_PROVIDER_API_KEY", raising=False)
    client = TestClient(app)

    clarify_res = client.post(
        "/clarify",
        json={
            "description": "Our CNC machine spindle bearing has failed. Marking appears to be SKF 6205. Need two.",
            "current_extraction": {
                "component_name": "Spindle Bearing",
                "category": "Bearing",
                "manufacturer": "SKF",
                "part_number": "6205",
                "quantity": 2,
                "extracted_specifications": {},
                "evidence": [],
            },
            "answers": [
                {
                    "question_id": "q_seal_or_suffix",
                    "field": "specifications.seal_or_suffix",
                    "answer": "2RS1",
                },
                {
                    "question_id": "q_inner_diameter",
                    "field": "specifications.inner_diameter",
                    "answer": "25mm",
                },
            ],
            "previously_asked_fields": [],
        },
    )
    assert clarify_res.status_code == 200
    data = clarify_res.json()
    assert data["manufacturer"] == "SKF"
    assert data["part_number"] == "6205"
    assert data["quantity"] == 2
    assert data["extracted_specifications"]["seal_or_suffix"] == "2RS1"
    assert data["extracted_specifications"]["inner_diameter"] == "25mm"
    # Answered fields must not be asked again
    remaining_fields = {q["field"] for q in data["clarification_questions"]}
    assert "specifications.seal_or_suffix" not in remaining_fields
    assert "specifications.inner_diameter" not in remaining_fields
    assert any(e["source"] == "CLARIFICATION_ANSWER" for e in data["evidence"])


def test_category_specific_questions_avoid_already_known_specs(monkeypatch):
    monkeypatch.delenv("AI_PROVIDER_API_KEY", raising=False)
    client = TestClient(app)

    res = client.post(
        "/identify",
        json={
            "description": (
                "Omron M18 inductive proximity sensor E2B-M18KN16-WP-B1 failed. "
                "16mm sensing distance, PNP NO output, 10-30VDC. Need 3 pcs."
            )
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["category"] == "Sensor"
    assert data["manufacturer"] == "Omron"
    assert data["part_number"] == "E2B-M18KN16-WP-B1"
    assert data["quantity"] == 3
    assert data["extracted_specifications"]["thread"] == "M18"
    assert data["extracted_specifications"]["sensing_distance"] == "16mm"
    assert data["extracted_specifications"]["output"] == "PNP NO"
    assert data["extracted_specifications"]["voltage"] == "10-30VDC"
    # Voltage, thread, output, sensing distance are all present so shouldn't be asked
    q_fields = {q["field"] for q in data["clarification_questions"]}
    assert "specifications.voltage" not in q_fields
    assert "specifications.output" not in q_fields


def test_image_validation_accepts_valid_formats_and_rejects_spoofed_mimes(monkeypatch):
    monkeypatch.delenv("AI_PROVIDER_API_KEY", raising=False)
    client = TestClient(app)

    # Valid JPEG, PNG, WebP
    ok_res = client.post(
        "/identify",
        json={
            "description": "Bearing failed on CNC axis",
            "images": [
                {"filename": "a.png", "mime_type": "image/png", "data_base64": VALID_PNG_B64, "purpose": "component"},
                {"filename": "b.jpg", "mime_type": "image/jpeg", "data_base64": VALID_JPEG_B64, "purpose": "marking"},
                {"filename": "c.webp", "mime_type": "image/webp", "data_base64": VALID_WEBP_B64, "purpose": "nameplate"},
            ],
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["identification_source"] == "RULE_BASED"

    # Spoofed mime_type (text bytes declared as image/png)
    spoof_b64 = base64.b64encode(b"#!/bin/sh\nrm -rf /").decode("ascii")
    bad_res = client.post(
        "/identify",
        json={
            "description": "Bearing failed on CNC axis",
            "images": [
                {"filename": "evil.png", "mime_type": "image/png", "data_base64": spoof_b64, "purpose": "component"}
            ],
        },
    )
    assert bad_res.status_code == 422


@pytest.mark.anyio
async def test_ai_provider_success_and_error_fallbacks():
    req = IdentifyRequest(
        description="Our CNC machine spindle bearing has failed. Marking SKF 6205. Need 2."
    )

    ok = await identify_component(req, provider_override=MockSuccessGeminiProvider())
    assert ok.identification_source == "AI_PROVIDER"
    assert ok.provider_status == "ok"
    assert ok.provider_name == "gemini"
    assert ok.manufacturer == "SKF"
    assert ok.part_number == "6205"
    assert any(e.source == "VISUAL_EXTRACTION" for e in ok.evidence)

    transport_fail = await identify_component(req, provider_override=MockTransportErrorProvider())
    assert transport_fail.identification_source == "RULE_BASED"
    assert transport_fail.provider_status == "provider_error"
    assert transport_fail.manufacturer == "SKF"
    assert transport_fail.part_number == "6205"

    malformed = await identify_component(req, provider_override=MockMalformedProvider())
    assert malformed.identification_source == "RULE_BASED"
    assert malformed.provider_status == "malformed_response"
    assert malformed.category == "Bearing"


@pytest.mark.anyio
async def test_clarify_with_provider_preserves_user_answers_on_failure():
    req = ClarifyRequest(
        description="Spindle bearing failed, marking 6205.",
        current_extraction=CurrentExtractionState(
            category="Bearing",
            part_number="6205",
        ),
        answers=[
            ClarificationAnswerInput(
                question_id="q_seal_or_suffix",
                field="specifications.seal_or_suffix",
                answer="ZZ",
            )
        ],
    )
    res = await clarify_component(req, provider_override=MockTransportErrorProvider())
    assert res.identification_source == "RULE_BASED"
    assert res.provider_status == "provider_error"
    assert res.extracted_specifications["seal_or_suffix"] == "ZZ"
