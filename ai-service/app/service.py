from typing import Optional
from app.clarification import evaluate_missing_and_clarifications
from app.config import Settings, get_settings
from app.fallback_extractor import run_rule_based_identification
from app.providers.base import (
    AIProvider,
    ProviderMalformedResponseError,
    ProviderRawExtraction,
    ProviderTransportError,
)
from app.providers.gemini import GeminiProvider
from app.schemas import (
    ClarificationAnswerInput,
    ClarifyRequest,
    CurrentExtractionState,
    FieldEvidence,
    IdentificationResponse,
    IdentifyRequest,
    KnownContext,
)


def build_provider(cfg: Settings) -> Optional[AIProvider]:
    if cfg.ai_provider in {"none", "disabled", "rule_based"}:
        return None
    if not cfg.ai_provider_api_key:
        return None
    if cfg.ai_provider == "gemini":
        return GeminiProvider(
            api_key=cfg.ai_provider_api_key,
            model_name=cfg.ai_model,
            timeout_seconds=cfg.request_timeout_seconds,
        )
    raise ProviderTransportError(f"Unsupported AI_PROVIDER '{cfg.ai_provider}'")


def _merge_provider_result(
    *,
    raw: ProviderRawExtraction,
    provider_name: str,
    model_name: str,
    known_context: Optional[KnownContext],
    current_extraction: Optional[CurrentExtractionState],
    answers: Optional[list[ClarificationAnswerInput]],
    previously_asked_fields: Optional[list[str]],
    has_images: bool,
) -> IdentificationResponse:
    # Preserve explicit user-supplied / previously confirmed values if AI returned None
    component_name = (
        raw.component_name
        or (current_extraction.component_name if current_extraction else None)
        or (known_context.component_name if known_context else None)
    )
    category = (
        raw.category
        or (current_extraction.category if current_extraction else None)
        or (known_context.category if known_context else None)
    )
    manufacturer = (
        raw.manufacturer
        or (current_extraction.manufacturer if current_extraction else None)
        or (known_context.manufacturer if known_context else None)
    )
    part_number = (
        raw.part_number
        or (current_extraction.part_number if current_extraction else None)
        or (known_context.part_number if known_context else None)
    )
    quantity = (
        raw.quantity
        or (current_extraction.quantity if current_extraction else None)
        or (known_context.quantity if known_context else None)
    )

    specs: dict = {}
    if known_context and known_context.specifications:
        specs.update(known_context.specifications)
    if current_extraction and current_extraction.extracted_specifications:
        specs.update(current_extraction.extracted_specifications)
    if raw.extracted_specifications:
        for k, v in raw.extracted_specifications.items():
            if v is not None and v != "":
                specs[k] = v

    answered_fields: set[str] = set(previously_asked_fields or [])
    for ans in answers or []:
        if ans.field:
            answered_fields.add(ans.field)

    evidence: list[FieldEvidence] = []
    if current_extraction and current_extraction.evidence:
        evidence.extend(current_extraction.evidence)
    evidence.extend(raw.evidence)

    missing_specs, clarification_questions = evaluate_missing_and_clarifications(
        category=category,
        component_name=component_name,
        manufacturer=manufacturer,
        part_number=part_number,
        quantity=quantity,
        specs=specs,
        has_images=has_images,
        answered_fields=answered_fields,
        existing_ai_questions=raw.clarification_questions,
    )

    return IdentificationResponse(
        identification_source="AI_PROVIDER",
        provider_status="ok",
        provider_name=provider_name,
        model_name=model_name,
        fallback_reason=None,
        component_name=component_name,
        category=category,
        manufacturer=manufacturer,
        part_number=part_number,
        quantity=quantity,
        extracted_specifications=specs,
        missing_specifications=missing_specs,
        confidence=round(raw.confidence, 2),
        evidence=evidence,
        alternative_candidates=raw.alternative_candidates,
        clarification_questions=clarification_questions,
    )


async def identify_component(
    req: IdentifyRequest,
    *,
    provider_override: Optional[AIProvider] = None,
) -> IdentificationResponse:
    cfg = get_settings()
    has_images = len(req.images) > 0

    if provider_override is None:
        if cfg.ai_provider in {"none", "disabled", "rule_based"}:
            return run_rule_based_identification(
                description=req.description,
                known_context=req.known_context,
                has_images=has_images,
                provider_status="disabled",
                fallback_reason="AI_PROVIDER is configured for deterministic rule-based mode.",
            )
        if not cfg.ai_provider_api_key:
            return run_rule_based_identification(
                description=req.description,
                known_context=req.known_context,
                has_images=has_images,
                provider_status="missing_api_key",
                fallback_reason="AI_PROVIDER_API_KEY is not configured; used deterministic rule-based extraction.",
            )

    try:
        provider = provider_override or build_provider(cfg)
        assert provider is not None
        raw = await provider.extract(
            description=req.description,
            known_context=req.known_context,
            images=req.images,
        )
        return _merge_provider_result(
            raw=raw,
            provider_name=provider.provider_name,
            model_name=provider.model_name,
            known_context=req.known_context,
            current_extraction=None,
            answers=None,
            previously_asked_fields=None,
            has_images=has_images,
        )
    except ProviderMalformedResponseError as exc:
        return run_rule_based_identification(
            description=req.description,
            known_context=req.known_context,
            has_images=has_images,
            provider_status="malformed_response",
            fallback_reason=f"AI provider returned malformed output ({exc}); used deterministic rule-based extraction.",
        )
    except ProviderTransportError as exc:
        return run_rule_based_identification(
            description=req.description,
            known_context=req.known_context,
            has_images=has_images,
            provider_status="provider_error",
            fallback_reason=f"AI provider unavailable ({exc}); used deterministic rule-based extraction.",
        )
    except Exception:
        return run_rule_based_identification(
            description=req.description,
            known_context=req.known_context,
            has_images=has_images,
            provider_status="provider_error",
            fallback_reason="Unexpected AI provider error; used deterministic rule-based extraction.",
        )


async def clarify_component(
    req: ClarifyRequest,
    *,
    provider_override: Optional[AIProvider] = None,
) -> IdentificationResponse:
    cfg = get_settings()
    has_images = len(req.images) > 0

    # First apply deterministic answer merging onto current_extraction so structured user answers
    # are guaranteed to be preserved even if an AI provider is active!
    deterministic_merged = run_rule_based_identification(
        description=req.description,
        known_context=req.known_context,
        has_images=has_images,
        provider_status="missing_api_key",
        fallback_reason="AI_PROVIDER_API_KEY is not configured; refined extraction deterministically.",
        current_extraction=req.current_extraction,
        answers=req.answers,
        previously_asked_fields=req.previously_asked_fields,
    )

    if provider_override is None:
        if cfg.ai_provider in {"none", "disabled", "rule_based"}:
            return deterministic_merged.model_copy(
                update={
                    "provider_status": "disabled",
                    "fallback_reason": "AI_PROVIDER is configured for deterministic rule-based mode.",
                }
            )
        if not cfg.ai_provider_api_key:
            return deterministic_merged

    baseline_state = CurrentExtractionState(
        component_name=deterministic_merged.component_name,
        category=deterministic_merged.category,
        manufacturer=deterministic_merged.manufacturer,
        part_number=deterministic_merged.part_number,
        quantity=deterministic_merged.quantity,
        extracted_specifications=deterministic_merged.extracted_specifications,
        evidence=deterministic_merged.evidence,
    )

    try:
        provider = provider_override or build_provider(cfg)
        assert provider is not None
        raw = await provider.extract(
            description=req.description,
            known_context=req.known_context,
            images=req.images,
            current_extraction=baseline_state,
            answers=req.answers,
        )
        return _merge_provider_result(
            raw=raw,
            provider_name=provider.provider_name,
            model_name=provider.model_name,
            known_context=req.known_context,
            current_extraction=baseline_state,
            answers=req.answers,
            previously_asked_fields=req.previously_asked_fields,
            has_images=has_images,
        )
    except ProviderMalformedResponseError as exc:
        return deterministic_merged.model_copy(
            update={
                "provider_status": "malformed_response",
                "fallback_reason": f"AI provider returned malformed output ({exc}); refined deterministically.",
            }
        )
    except ProviderTransportError as exc:
        return deterministic_merged.model_copy(
            update={
                "provider_status": "provider_error",
                "fallback_reason": f"AI provider unavailable ({exc}); refined deterministically.",
            }
        )
    except Exception:
        return deterministic_merged.model_copy(
            update={
                "provider_status": "provider_error",
                "fallback_reason": "Unexpected AI provider error; refined deterministically.",
            }
        )
