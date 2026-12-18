import json
import re
from typing import Any, Optional
import httpx
from pydantic import ValidationError
from app.providers.base import (
    AIProvider,
    ProviderMalformedResponseError,
    ProviderRawExtraction,
    ProviderTransportError,
)
from app.schemas import (
    ClarificationAnswerInput,
    CurrentExtractionState,
    ImageInput,
    KnownContext,
)

SYSTEM_INSTRUCTION = """You are an industrial maintenance engineering assistant for Tether, an industrial spare-part recovery network.
Extract structured spare-part requirements from a machine breakdown report and any attached component/marking/nameplate images.

STRICT SAFETY RULES:
1. NEVER invent or guess an exact part_number, manufacturer, dimension, voltage, or technical specification.
2. If a value is unknown, illegible, or unstated, set it to null (or omit it from extracted_specifications).
3. Allowed category values ONLY: "Bearing", "Motor", "Sensor", "Belt", "Valve", "Switch", "Other", or null if unknown.
4. Distinguish provenance accurately in the `evidence` array using ONLY these `source` values:
   - "USER_PROVIDED": explicitly stated in the user's text or structured context
   - "VISUAL_EXTRACTION": directly read from visible text/markings/nameplate in an attached image
   - "AI_INFERENCE": inferred category or component type from functional context (never use AI_INFERENCE to fabricate a part number!)
   - "CLARIFICATION_ANSWER": directly supplied in a user clarification answer
5. Visual similarity of a housing is NEVER proof of mechanical compatibility.

Return ONLY valid JSON matching this structure:
{
  "component_name": string | null,
  "category": "Bearing" | "Motor" | "Sensor" | "Belt" | "Valve" | "Switch" | "Other" | null,
  "manufacturer": string | null,
  "part_number": string | null,
  "quantity": integer | null,
  "extracted_specifications": { "<spec_key>": "<explicit_value>" },
  "confidence": number (0.0 to 1.0),
  "evidence": [
    {
      "field": string,
      "value": any,
      "source": "USER_PROVIDED" | "VISUAL_EXTRACTION" | "AI_INFERENCE" | "CLARIFICATION_ANSWER",
      "confidence": number (0.0 to 1.0),
      "rationale": string
    }
  ],
  "alternative_candidates": [
    {
      "component_name": string,
      "category": "Bearing" | "Motor" | "Sensor" | "Belt" | "Valve" | "Switch" | "Other" | null,
      "manufacturer": string | null,
      "part_number": string | null,
      "confidence": number (0.0 to 1.0),
      "rationale": string
    }
  ],
  "clarification_questions": [
    {
      "question_id": string,
      "field": string,
      "question": string,
      "reason": string,
      "priority": "high" | "medium" | "low"
    }
  ]
}"""


def _sanitize_error_message(message: str, api_key: str) -> str:
    sanitized = message
    if api_key:
        sanitized = sanitized.replace(api_key, "[REDACTED]")
    sanitized = re.sub(r"(key|token|secret)=([A-Za-z0-9_\-]+)", r"\1=[REDACTED]", sanitized, flags=re.I)
    return sanitized[:300]


def _strip_markdown_fences(raw_text: str) -> str:
    trimmed = raw_text.strip()
    if trimmed.startswith("```"):
        trimmed = re.sub(r"^```(?:json)?\s*", "", trimmed, flags=re.I)
        trimmed = re.sub(r"\s*```$", "", trimmed)
    return trimmed.strip()


class GeminiProvider(AIProvider):
    provider_name = "gemini"

    def __init__(
        self,
        *,
        api_key: str,
        model_name: str = "gemini-2.5-flash",
        timeout_seconds: float = 20.0,
        http_client: Optional[httpx.AsyncClient] = None,
    ) -> None:
        self._api_key = api_key
        self.model_name = model_name
        self._timeout_seconds = timeout_seconds
        self._http_client = http_client

    def _build_parts(
        self,
        *,
        description: str,
        known_context: Optional[KnownContext],
        images: Optional[list[ImageInput]],
        current_extraction: Optional[CurrentExtractionState],
        answers: Optional[list[ClarificationAnswerInput]],
    ) -> list[dict[str, Any]]:
        prompt_sections = [f"BREAKDOWN DESCRIPTION:\n{description.strip()}"]

        if known_context:
            ctx_dict = known_context.model_dump(exclude_none=True)
            if ctx_dict:
                prompt_sections.append(f"USER-SUPPLIED CONTEXT:\n{json.dumps(ctx_dict, indent=2)}")

        if current_extraction:
            cur_dict = current_extraction.model_dump(exclude_none=True)
            if cur_dict:
                prompt_sections.append(
                    "PREVIOUS EXTRACTION STATE (preserve confirmed/user values unless explicitly corrected below):\n"
                    f"{json.dumps(cur_dict, indent=2)}"
                )

        if answers:
            ans_list = [a.model_dump(exclude_none=True) for a in answers]
            prompt_sections.append(f"USER CLARIFICATION ANSWERS:\n{json.dumps(ans_list, indent=2)}")

        parts: list[dict[str, Any]] = [{"text": "\n\n".join(prompt_sections)}]

        for idx, img in enumerate(images or [], start=1):
            parts.append(
                {
                    "text": f"Attached Image #{idx} (purpose={img.purpose}, filename={img.filename}):"
                }
            )
            parts.append(
                {
                    "inline_data": {
                        "mime_type": img.mime_type,
                        "data": img.data_base64,
                    }
                }
            )

        return parts

    async def extract(
        self,
        *,
        description: str,
        known_context: Optional[KnownContext] = None,
        images: Optional[list[ImageInput]] = None,
        current_extraction: Optional[CurrentExtractionState] = None,
        answers: Optional[list[ClarificationAnswerInput]] = None,
    ) -> ProviderRawExtraction:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model_name}:generateContent"
        payload = {
            "systemInstruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
            "contents": [
                {
                    "role": "user",
                    "parts": self._build_parts(
                        description=description,
                        known_context=known_context,
                        images=images,
                        current_extraction=current_extraction,
                        answers=answers,
                    ),
                }
            ],
            "generationConfig": {
                "temperature": 0.1,
                "responseMimeType": "application/json",
            },
        }
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self._api_key,
        }

        try:
            if self._http_client is not None:
                response = await self._http_client.post(
                    url,
                    json=payload,
                    headers=headers,
                    timeout=self._timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                    response = await client.post(url, json=payload, headers=headers)
        except httpx.HTTPError as exc:
            safe_msg = _sanitize_error_message(str(exc), self._api_key)
            raise ProviderTransportError(f"Gemini transport failure: {safe_msg}") from exc

        if response.status_code >= 400:
            detail = ""
            try:
                err_body = response.json()
                raw_msg = err_body.get("error", {}).get("message")
                if raw_msg:
                    detail = f": {_sanitize_error_message(str(raw_msg), self._api_key)}"
            except Exception:
                pass
            raise ProviderTransportError(
                f"Gemini API returned HTTP {response.status_code}{detail}"
            )

        try:
            envelope = response.json()
        except ValueError as exc:
            raise ProviderMalformedResponseError("Gemini response was not valid JSON") from exc

        try:
            candidates = envelope.get("candidates") or []
            raw_text = candidates[0]["content"]["parts"][0]["text"]
        except (IndexError, KeyError, TypeError) as exc:
            raise ProviderMalformedResponseError(
                "Gemini response did not contain candidate text output"
            ) from exc

        cleaned = _strip_markdown_fences(raw_text)
        try:
            parsed_obj = json.loads(cleaned)
        except ValueError as exc:
            raise ProviderMalformedResponseError(
                "Gemini candidate output was not valid JSON"
            ) from exc

        if not isinstance(parsed_obj, dict):
            raise ProviderMalformedResponseError("Gemini JSON output must be an object")

        try:
            return ProviderRawExtraction.model_validate(parsed_obj)
        except ValidationError as exc:
            raise ProviderMalformedResponseError(
                f"Gemini output failed schema validation ({len(exc.errors())} issue(s))"
            ) from exc
