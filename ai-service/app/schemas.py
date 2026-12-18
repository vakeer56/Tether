import base64
import binascii
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, model_validator

ComponentCategory = Literal[
    "Bearing",
    "Motor",
    "Sensor",
    "Belt",
    "Valve",
    "Switch",
    "Other",
]

EvidenceSource = Literal[
    "USER_PROVIDED",
    "VISUAL_EXTRACTION",
    "AI_INFERENCE",
    "CLARIFICATION_ANSWER",
    "RULE_BASED",
]

IdentificationSource = Literal["AI_PROVIDER", "RULE_BASED"]

ProviderStatus = Literal[
    "ok",
    "missing_api_key",
    "provider_error",
    "malformed_response",
    "disabled",
]

SupportedImageMime = Literal["image/jpeg", "image/png", "image/webp"]
ImagePurpose = Literal["component", "marking", "nameplate", "context"]
QuestionPriority = Literal["high", "medium", "low"]

MAX_IMAGE_BYTES = 5 * 1024 * 1024


def detect_magic_mime(raw_bytes: bytes) -> Optional[str]:
    if len(raw_bytes) >= 3 and raw_bytes[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if len(raw_bytes) >= 8 and raw_bytes[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        return "image/webp"
    return None


class HealthResponse(BaseModel):
    status: str
    service: str
    provider: str
    model: str
    api_key_configured: bool
    timestamp: str


class ImageInput(BaseModel):
    filename: str = Field(default="upload.jpg", max_length=255)
    mime_type: SupportedImageMime
    data_base64: str = Field(min_length=4)
    purpose: ImagePurpose = "component"

    @model_validator(mode="after")
    def validate_binary_signature(self) -> "ImageInput":
        payload = self.data_base64.strip()
        if payload.startswith("data:") and "," in payload:
            payload = payload.split(",", 1)[1]
        try:
            decoded = base64.b64decode(payload, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("Invalid base64 image data") from exc

        if not decoded:
            raise ValueError("Image payload cannot be empty")
        if len(decoded) > MAX_IMAGE_BYTES:
            raise ValueError(f"Image exceeds maximum allowed size of {MAX_IMAGE_BYTES} bytes")

        actual_mime = detect_magic_mime(decoded)
        if actual_mime is None:
            raise ValueError("Unsupported or corrupted image file signature (allowed: JPEG, PNG, WebP)")
        if actual_mime != self.mime_type:
            raise ValueError(
                f"Declared mime_type '{self.mime_type}' does not match actual binary signature '{actual_mime}'"
            )

        self.data_base64 = payload
        return self


class KnownContext(BaseModel):
    machine_name: Optional[str] = Field(default=None, max_length=200)
    machine_model: Optional[str] = Field(default=None, max_length=200)
    component_name: Optional[str] = Field(default=None, max_length=200)
    category: Optional[ComponentCategory] = None
    manufacturer: Optional[str] = Field(default=None, max_length=150)
    part_number: Optional[str] = Field(default=None, max_length=150)
    quantity: Optional[int] = Field(default=None, ge=1, le=100000)
    specifications: dict[str, Any] = Field(default_factory=dict)


class FieldEvidence(BaseModel):
    field: str = Field(min_length=1, max_length=120)
    value: Any = None
    source: EvidenceSource
    confidence: float = Field(ge=0.0, le=1.0)
    rationale: str = Field(min_length=1, max_length=500)


class AlternativeCandidate(BaseModel):
    component_name: str = Field(min_length=1, max_length=200)
    category: Optional[ComponentCategory] = None
    manufacturer: Optional[str] = None
    part_number: Optional[str] = None
    confidence: float = Field(ge=0.0, le=1.0)
    rationale: str = Field(min_length=1, max_length=500)


class ClarificationQuestion(BaseModel):
    question_id: str = Field(min_length=1, max_length=100)
    field: str = Field(min_length=1, max_length=120)
    question: str = Field(min_length=5, max_length=400)
    reason: str = Field(min_length=3, max_length=400)
    priority: QuestionPriority = "medium"


class IdentifyRequest(BaseModel):
    description: str = Field(min_length=3, max_length=5000)
    known_context: Optional[KnownContext] = None
    images: list[ImageInput] = Field(default_factory=list, max_length=5)


class ClarificationAnswerInput(BaseModel):
    question_id: Optional[str] = Field(default=None, max_length=100)
    field: Optional[str] = Field(default=None, max_length=120)
    question: Optional[str] = Field(default=None, max_length=400)
    answer: str = Field(min_length=1, max_length=2000)


class CurrentExtractionState(BaseModel):
    component_name: Optional[str] = None
    category: Optional[ComponentCategory] = None
    manufacturer: Optional[str] = None
    part_number: Optional[str] = None
    quantity: Optional[int] = Field(default=None, ge=1)
    extracted_specifications: dict[str, Any] = Field(default_factory=dict)
    evidence: list[FieldEvidence] = Field(default_factory=list)


class ClarifyRequest(BaseModel):
    description: str = Field(min_length=3, max_length=5000)
    known_context: Optional[KnownContext] = None
    current_extraction: CurrentExtractionState = Field(default_factory=CurrentExtractionState)
    answers: list[ClarificationAnswerInput] = Field(min_length=1, max_length=20)
    previously_asked_fields: list[str] = Field(default_factory=list)
    images: list[ImageInput] = Field(default_factory=list, max_length=5)


class IdentificationResponse(BaseModel):
    identification_source: IdentificationSource
    provider_status: ProviderStatus = "ok"
    provider_name: Optional[str] = None
    model_name: Optional[str] = None
    fallback_reason: Optional[str] = None
    component_name: Optional[str] = None
    category: Optional[ComponentCategory] = None
    manufacturer: Optional[str] = None
    part_number: Optional[str] = None
    quantity: Optional[int] = Field(default=None, ge=1)
    extracted_specifications: dict[str, Any] = Field(default_factory=dict)
    missing_specifications: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)
    evidence: list[FieldEvidence] = Field(default_factory=list)
    alternative_candidates: list[AlternativeCandidate] = Field(default_factory=list)
    clarification_questions: list[ClarificationQuestion] = Field(default_factory=list)
    safety_notice: str = (
        "Extracted requirements must be reviewed and explicitly confirmed by an authorized user "
        "before technical compatibility matching."
    )
