from abc import ABC, abstractmethod
from typing import Any, Optional
from pydantic import BaseModel, Field
from app.schemas import (
    AlternativeCandidate,
    ClarificationAnswerInput,
    ClarificationQuestion,
    ComponentCategory,
    CurrentExtractionState,
    FieldEvidence,
    ImageInput,
    KnownContext,
)


class ProviderError(Exception):
    """Base sanitized AI provider error (never contains credentials)."""


class ProviderTransportError(ProviderError):
    """Network, timeout, quota, or upstream HTTP error from the AI provider."""


class ProviderMalformedResponseError(ProviderError):
    """Provider responded, but output was not valid JSON or failed schema validation."""


class ProviderRawExtraction(BaseModel):
    component_name: Optional[str] = None
    category: Optional[ComponentCategory] = None
    manufacturer: Optional[str] = None
    part_number: Optional[str] = None
    quantity: Optional[int] = Field(default=None, ge=1)
    extracted_specifications: dict[str, Any] = Field(default_factory=dict)
    confidence: float = Field(ge=0.0, le=1.0)
    evidence: list[FieldEvidence] = Field(default_factory=list)
    alternative_candidates: list[AlternativeCandidate] = Field(default_factory=list)
    clarification_questions: list[ClarificationQuestion] = Field(default_factory=list)


class AIProvider(ABC):
    provider_name: str
    model_name: str

    @abstractmethod
    async def extract(
        self,
        *,
        description: str,
        known_context: Optional[KnownContext] = None,
        images: Optional[list[ImageInput]] = None,
        current_extraction: Optional[CurrentExtractionState] = None,
        answers: Optional[list[ClarificationAnswerInput]] = None,
    ) -> ProviderRawExtraction:
        raise NotImplementedError
