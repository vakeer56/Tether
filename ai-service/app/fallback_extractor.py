import re
from typing import Any, Optional
from app.clarification import evaluate_missing_and_clarifications
from app.schemas import (
    ClarificationAnswerInput,
    ComponentCategory,
    CurrentExtractionState,
    FieldEvidence,
    IdentificationResponse,
    KnownContext,
    ProviderStatus,
)

# Ordered phrase patterns -> (Category, Suggested Component Name)
COMPONENT_PHRASES: list[tuple[re.Pattern[str], ComponentCategory, str]] = [
    (re.compile(r"\bangular\s+contact\s+(?:spindle\s+)?bearing(?:s)?\b", re.I), "Bearing", "Angular Contact Ball Bearing"),
    (re.compile(r"\bdeep\s+groove\s+(?:ball\s+)?bearing(?:s)?\b", re.I), "Bearing", "Deep Groove Ball Bearing"),
    (re.compile(r"\bspindle\s+bearing(?:s)?\b", re.I), "Bearing", "Spindle Bearing"),
    (re.compile(r"\broller\s+bearing(?:s)?\b", re.I), "Bearing", "Roller Bearing"),
    (re.compile(r"\bball\s+bearing(?:s)?\b", re.I), "Bearing", "Ball Bearing"),
    (re.compile(r"\bbearing(?:s)?\b", re.I), "Bearing", "Industrial Bearing"),
    (re.compile(r"\bservo\s+motor(?:s)?\b", re.I), "Motor", "Servo Motor"),
    (re.compile(r"\binduction\s+motor(?:s)?\b", re.I), "Motor", "Induction Motor"),
    (re.compile(r"\bspindle\s+motor(?:s)?\b", re.I), "Motor", "Spindle Motor"),
    (re.compile(r"\b(?:electric\s+|industrial\s+|3-phase\s+|three-phase\s+)?motor(?:s)?\b", re.I), "Motor", "Industrial Electric Motor"),
    (re.compile(r"\binductive\s+proximity\s+sensor(?:s)?\b", re.I), "Sensor", "Inductive Proximity Sensor"),
    (re.compile(r"\bproximity\s+sensor(?:s)?\b", re.I), "Sensor", "Proximity Sensor"),
    (re.compile(r"\bphotoelectric\s+(?:retro-reflective\s+)?sensor(?:s)?\b", re.I), "Sensor", "Photoelectric Sensor"),
    (re.compile(r"\bpressure\s+sensor(?:s)?\b", re.I), "Sensor", "Pressure Sensor"),
    (re.compile(r"\bsensor(?:s)?\b", re.I), "Sensor", "Industrial Sensor"),
    (re.compile(r"\btiming\s+belt(?:s)?\b", re.I), "Belt", "Synchronous Timing Belt"),
    (re.compile(r"\bv-belt(?:s)?\b|\bvee\s+belt(?:s)?\b", re.I), "Belt", "Industrial V-Belt"),
    (re.compile(r"\bconveyor\s+belt(?:s)?\b", re.I), "Belt", "Conveyor Belt"),
    (re.compile(r"\bbelt(?:s)?\b", re.I), "Belt", "Industrial Drive Belt"),
    (re.compile(r"\bhydraulic\s+(?:directional\s+(?:control\s+)?)?valve(?:s)?\b", re.I), "Valve", "Hydraulic Directional Control Valve"),
    (re.compile(r"\bpneumatic\s+(?:solenoid\s+)?valve(?:s)?\b", re.I), "Valve", "Pneumatic Solenoid Valve"),
    (re.compile(r"\bsolenoid\s+valve(?:s)?\b", re.I), "Valve", "Solenoid Valve"),
    (re.compile(r"\bdirectional\s+control\s+valve(?:s)?\b", re.I), "Valve", "Directional Control Valve"),
    (re.compile(r"\bvalve(?:s)?\b", re.I), "Valve", "Industrial Valve"),
    (re.compile(r"\bemergency\s+stop\s+(?:pushbutton\s+)?switch(?:es)?\b|\be-stop\b", re.I), "Switch", "Emergency Stop Switch"),
    (re.compile(r"\blimit\s+switch(?:es)?\b", re.I), "Switch", "Limit Switch"),
    (re.compile(r"\bpressure\s+switch(?:es)?\b", re.I), "Switch", "Pressure Switch"),
    (re.compile(r"\bswitch(?:es)?\b", re.I), "Switch", "Industrial Switch"),
]

# Explicit industrial manufacturers — never inferred unless explicitly matched in text
KNOWN_MANUFACTURERS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bSchneider\s+Electric\b", re.I), "Schneider Electric"),
    (re.compile(r"\bTelemecanique\b", re.I), "Schneider Electric"),
    (re.compile(r"\bSchneider\b", re.I), "Schneider Electric"),
    (re.compile(r"\bBosch\s+Rexroth\b|\bRexroth\b", re.I), "Bosch Rexroth"),
    (re.compile(r"\bPepperl\s*\+\s*Fuchs\b", re.I), "Pepperl+Fuchs"),
    (re.compile(r"\bAllen[-\s]Bradley\b", re.I), "Allen-Bradley"),
    (re.compile(r"\bSEW[-\s]Eurodrive\b", re.I), "SEW-Eurodrive"),
    (re.compile(r"\bBharat\s+Bijlee\b", re.I), "Bharat Bijlee"),
    (re.compile(r"\bSKF\b", re.I), "SKF"),
    (re.compile(r"\bFAG\b", re.I), "FAG"),
    (re.compile(r"\bNSK\b", re.I), "NSK"),
    (re.compile(r"\bNTN\b", re.I), "NTN"),
    (re.compile(r"\bTimken\b", re.I), "Timken"),
    (re.compile(r"\bINA\b", re.I), "INA"),
    (re.compile(r"\bKoyo\b", re.I), "Koyo"),
    (re.compile(r"\bNachi\b", re.I), "Nachi"),
    (re.compile(r"\bSiemens\b", re.I), "Siemens"),
    (re.compile(r"\bABB\b"), "ABB"),
    (re.compile(r"\bWEG\b"), "WEG"),
    (re.compile(r"\bKirloskar\b", re.I), "Kirloskar"),
    (re.compile(r"\bCrompton\b", re.I), "Crompton"),
    (re.compile(r"\bFanuc\b", re.I), "Fanuc"),
    (re.compile(r"\bMitsubishi\b", re.I), "Mitsubishi"),
    (re.compile(r"\bOmron\b", re.I), "Omron"),
    (re.compile(r"\bSick\b", re.I), "Sick"),
    (re.compile(r"\bIFM\b"), "IFM"),
    (re.compile(r"\bBalluff\b", re.I), "Balluff"),
    (re.compile(r"\bKeyence\b", re.I), "Keyence"),
    (re.compile(r"\bTurck\b", re.I), "Turck"),
    (re.compile(r"\bGates\b", re.I), "Gates"),
    (re.compile(r"\bFenner\b", re.I), "Fenner"),
    (re.compile(r"\bOptibelt\b", re.I), "Optibelt"),
    (re.compile(r"\bContiTech\b|\bContinental\b", re.I), "ContiTech"),
    (re.compile(r"\bMitsuboshi\b", re.I), "Mitsuboshi"),
    (re.compile(r"\bFesto\b", re.I), "Festo"),
    (re.compile(r"\bSMC\b"), "SMC"),
    (re.compile(r"\bYuken\b", re.I), "Yuken"),
    (re.compile(r"\bParker\b", re.I), "Parker"),
    (re.compile(r"\bDanfoss\b", re.I), "Danfoss"),
    (re.compile(r"\bEaton\b", re.I), "Eaton"),
    (re.compile(r"\bVickers\b", re.I), "Vickers"),
    (re.compile(r"\bASCO\b", re.I), "ASCO"),
    (re.compile(r"\bNorgren\b", re.I), "Norgren"),
    (re.compile(r"\bHoneywell\b", re.I), "Honeywell"),
    (re.compile(r"\bPilz\b", re.I), "Pilz"),
    (re.compile(r"\bSchmersal\b", re.I), "Schmersal"),
]

WORD_NUMBERS: dict[str, int] = {
    "one": 1,
    "a": 1,
    "an": 1,
    "single": 1,
    "two": 2,
    "pair": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
}

# Tokens that look alphanumeric like units/ratings and MUST NOT be mistaken for part numbers
UNIT_OR_SPEC_BLACKLIST = {
    "24VDC", "24VAC", "230VAC", "415VAC", "110VAC", "12VDC", "415V", "230V", "24V", "110V", "380V",
    "IP65", "IP66", "IP67", "IP68", "IP54", "IP55",
    "M8", "M12", "M16", "M18", "M22", "M30",
    "G1/8", "G1/4", "G3/8", "G1/2", "1/8", "1/4", "3/8", "1/2",
    "1NO", "1NC", "2NO", "2NC", "5/2", "5/3", "4/3", "3/2", "2/2",
    "IE2", "IE3", "IE4", "NG6", "NG10", "B3", "B5", "B14",
    "CNC", "PLC", "MRO", "MIDC", "RPM", "3-PHASE",
}


def _extract_category_and_name(text: str) -> tuple[Optional[ComponentCategory], Optional[str]]:
    for pattern, cat, comp_name in COMPONENT_PHRASES:
        if pattern.search(text):
            return cat, comp_name
    return None, None


def _extract_manufacturer(text: str) -> Optional[str]:
    for pattern, canonical in KNOWN_MANUFACTURERS:
        if pattern.search(text):
            return canonical
    return None


def _clean_part_token(token: str) -> str:
    return token.strip().strip(".,;:()[]{}\"'")


def _is_plausible_part_number(token: str) -> bool:
    cleaned = _clean_part_token(token)
    if len(cleaned) < 3 or len(cleaned) > 50:
        return False
    upper = cleaned.upper()
    if upper in UNIT_OR_SPEC_BLACKLIST:
        return False
    # Reject pure measurement tokens like 35mm, 5.5kW, 1440rpm, 315bar
    if re.match(r"^\d+(?:\.\d+)?(?:MM|CM|M|KW|HP|W|V|VDC|VAC|A|MA|BAR|PSI|RPM|HZ|DEG)$", upper):
        return False
    # Must contain at least one digit
    if not any(ch.isdigit() for ch in cleaned):
        return False
    return True


def _extract_part_number(text: str, manufacturer: Optional[str], category: Optional[str]) -> Optional[str]:
    # 1. Explicit labeled part number / marking / model code
    labeled_patterns = [
        re.compile(
            r"(?:part\s*(?:no|number|#)|p/n|catalog\s*(?:no|number)|marking(?:\s+appears\s+to\s+be|\s+reads|\s+is)?|code|designation)\s*[:=-]?\s*(?:[A-Za-z]+\s+)?([A-Z0-9][A-Z0-9.\-/]{1,40})",
            re.I,
        ),
    ]
    for pat in labeled_patterns:
        for m in pat.finditer(text):
            candidate = _clean_part_token(m.group(1))
            # If group(1) happened to capture brand name because of phrasing, check token right after brand
            if manufacturer and candidate.lower() == manufacturer.lower():
                continue
            if _is_plausible_part_number(candidate):
                return candidate

    # 2. Token immediately following detected manufacturer (e.g. "SKF 6205", "SKF 6207-2RS1", "Gates B68", "FAG 7206-B-TVP")
    if manufacturer:
        brand_follow = re.compile(
            rf"\b{re.escape(manufacturer)}\s+(?:[A-Za-z-]+\s+)?([A-Z0-9][A-Z0-9.\-/]{{1,38}})\b",
            re.I,
        )
        m = brand_follow.search(text)
        if m:
            candidate = _clean_part_token(m.group(1))
            if _is_plausible_part_number(candidate):
                return candidate

    # 3. Hyphenated/slashed industrial part code containing both letters and digits (e.g. E2B-M18KN16-WP-B1, HTD-1120-8M-30, 6207-2RS1, M22-PV/KC11/IY)
    compound_re = re.compile(r"\b([A-Z0-9]{2,}(?:[-/][A-Z0-9]{1,}){1,6})\b", re.I)
    for m in compound_re.finditer(text):
        candidate = _clean_part_token(m.group(1))
        if (
            any(c.isalpha() for c in candidate)
            and any(c.isdigit() for c in candidate)
            and _is_plausible_part_number(candidate)
        ):
            return candidate

    # 4. Compact alphanumeric catalog codes (>= 6 chars with both upper letters & digits, e.g., XCKP2118P16, WL12G-3B2531)
    alnum_re = re.compile(r"\b([A-Z]{2,6}\d{2,}[A-Z0-9]{1,15})\b")
    for m in alnum_re.finditer(text):
        candidate = _clean_part_token(m.group(1))
        if _is_plausible_part_number(candidate):
            return candidate

    # 5. Standard 4-5 digit ISO bearing series numbers when category is Bearing (e.g. "bearing 6205", "6308 bearing")
    if category == "Bearing":
        bearing_num = re.search(r"\b([3567]\d{3,4}(?:[-\s]?(?:2RS1?|ZZ|2Z|C3))?)\b", text, re.I)
        if bearing_num:
            return bearing_num.group(1).strip().replace(" ", "-")

    return None


def _extract_quantity(text: str) -> Optional[int]:
    # Numeric quantity patterns: "need 2", "qty: 4", "3 pcs", "require 5 replacement"
    num_patterns = [
        re.compile(r"\b(?:qty|quantity)\s*[:=-]?\s*(\d{1,5})\b", re.I),
        re.compile(
            r"\b(?:need|needs|require|requires|requesting|order|replace\s+with|urgently\s+need)\s+(\d{1,5})\b",
            re.I,
        ),
        re.compile(
            r"\b(\d{1,5})\s*(?:pcs|pieces|units|nos|bearings|motors|sensors|belts|valves|switches|replacements)\b",
            re.I,
        ),
    ]
    for pat in num_patterns:
        m = pat.search(text)
        if m:
            val = int(m.group(1))
            if val >= 1:
                return val

    # Word quantity patterns: "need two replacement bearings", "urgently need three sensors"
    word_pat = re.compile(
        r"\b(?:need|needs|require|requires|requesting|urgently\s+need)\s+"
        r"(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a\s+pair\s+of|single)\s+"
        r"(?:replacement\s+|spare\s+|new\s+)?(?:bearing|motor|sensor|belt|valve|switch|unit|piece|part)",
        re.I,
    )
    m = word_pat.search(text)
    if m:
        phrase = m.group(1).lower()
        if "pair" in phrase:
            return 2
        return WORD_NUMBERS.get(phrase)

    return None


def extract_technical_specifications(text: str) -> dict[str, Any]:
    specs: dict[str, Any] = {}

    # Power (kW / HP)
    kw_match = re.search(r"\b(\d+(?:\.\d+)?)\s*kW\b", text, re.I)
    if kw_match:
        specs["power_kw"] = float(kw_match.group(1))
    hp_match = re.search(r"\b(\d+(?:\.\d+)?)\s*HP\b", text, re.I)
    if hp_match:
        specs["power_hp"] = float(hp_match.group(1))

    # Voltage (e.g., 10-30VDC, 24V DC, 415V AC, 230V)
    volt_match = re.search(r"\b(\d{1,3}(?:\s*[-–]\s*\d{1,3})?\s*V(?:\s*(?:AC|DC))?)\b", text, re.I)
    if volt_match:
        specs["voltage"] = re.sub(r"\s+", "", volt_match.group(1)).upper()

    # Phase
    if re.search(r"\b(?:3[-\s]?phase|three[-\s]?phase)\b", text, re.I):
        specs["phase"] = "3-phase"
    elif re.search(r"\b(?:1[-\s]?phase|single[-\s]?phase)\b", text, re.I):
        specs["phase"] = "1-phase"

    # RPM
    rpm_match = re.search(r"\b(\d{3,5})\s*RPM\b", text, re.I)
    if rpm_match:
        specs["rpm"] = int(rpm_match.group(1))

    # Dimensions AxBxC mm (e.g. 35x72x17mm or 35 x 72 x 17 mm)
    dims_3 = re.search(
        r"\b(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*mm\b",
        text,
        re.I,
    )
    if dims_3:
        specs["inner_diameter"] = f"{dims_3.group(1)}mm"
        specs["outer_diameter"] = f"{dims_3.group(2)}mm"
        specs["width"] = f"{dims_3.group(3)}mm"

    # Explicit bore / inner diameter, outer diameter, width, length, pitch
    id_match = re.search(
        r"\b(?:inner\s+diameter|bore|id)\s*(?:is|of|=|:)?\s*(\d+(?:\.\d+)?\s*mm)\b",
        text,
        re.I,
    )
    if id_match:
        specs["inner_diameter"] = re.sub(r"\s+", "", id_match.group(1)).lower()

    od_match = re.search(
        r"\b(?:outer\s+diameter|od)\s*(?:is|of|=|:)?\s*(\d+(?:\.\d+)?\s*mm)\b",
        text,
        re.I,
    )
    if od_match:
        specs["outer_diameter"] = re.sub(r"\s+", "", od_match.group(1)).lower()

    width_match = re.search(
        r"\b(?:width|top\s+width)\s*(?:is|of|=|:)?\s*(\d+(?:\.\d+)?\s*mm)\b",
        text,
        re.I,
    )
    if width_match:
        specs["width"] = re.sub(r"\s+", "", width_match.group(1)).lower()

    len_match = re.search(
        r"\b(?:pitch\s+length|length)\s*(?:is|of|=|:)?\s*(\d+(?:\.\d+)?\s*(?:mm|m))\b",
        text,
        re.I,
    )
    if len_match:
        specs["length"] = re.sub(r"\s+", "", len_match.group(1)).lower()

    pitch_match = re.search(r"\b(?:pitch\s*(?:is|of|=|:)?\s*(\d+(?:\.\d+)?\s*mm)|\b(5M|8M|14M)\b)", text, re.I)
    if pitch_match:
        val = pitch_match.group(1) or pitch_match.group(2)
        if val:
            specs["pitch"] = re.sub(r"\s+", "", val)

    # Metric thread (M8, M12, M18, M22, M30)
    thread_match = re.search(r"\b(M(?:8|12|16|18|22|30))\b", text)
    if thread_match:
        specs["thread"] = thread_match.group(1).upper()

    # Sensing distance
    sense_match = re.search(
        r"\b(\d+(?:\.\d+)?\s*(?:mm|cm|m))\s+sensing\s+(?:distance|range)\b|\bsensing\s+(?:distance|range)\s*(?:is|of|=|:)?\s*(\d+(?:\.\d+)?\s*(?:mm|cm|m))\b",
        text,
        re.I,
    )
    if sense_match:
        raw_s = sense_match.group(1) or sense_match.group(2)
        specs["sensing_distance"] = re.sub(r"\s+", "", raw_s).lower()

    # Sensor output PNP/NPN NO/NC
    out_match = re.search(r"\b(PNP|NPN)(?:\s*(NO|NC|NO\+NC))?\b", text, re.I)
    if out_match:
        out_str = out_match.group(1).upper()
        if out_match.group(2):
            out_str += f" {out_match.group(2).upper()}"
        specs["output"] = out_str

    # Switch contacts (1NO+1NC, 2NC, etc.)
    contact_match = re.search(r"\b(\d\s*NO\s*\+\s*\d\s*NC|\d\s*NC|\d\s*NO)\b", text, re.I)
    if contact_match:
        specs["contacts"] = re.sub(r"\s+", "", contact_match.group(1)).upper()

    # Valve function (5/2, 5/3, 4/3, 3/2, 2/2)
    valve_fn = re.search(r"\b([2345]/[23])(?:[-\s]?way)?(?:\s+(monostable|bistable))?\b", text, re.I)
    if valve_fn:
        fn_str = valve_fn.group(1)
        if valve_fn.group(2):
            fn_str += f" {valve_fn.group(2).lower()}"
        specs["function"] = fn_str

    # Port / subplate size (G1/8, G1/4, G3/8, G1/2, NG6, CETOP 3)
    port_match = re.search(r"\b(G1/8|G1/4|G3/8|G1/2|NG6|NG10|CETOP\s*[35])\b", text, re.I)
    if port_match:
        specs["port_size"] = re.sub(r"\s+", " ", port_match.group(1).upper())

    # Pressure (bar / psi)
    press_match = re.search(r"\b(\d+(?:\.\d+)?)\s*(bar|psi)\b", text, re.I)
    if press_match:
        specs["pressure"] = f"{press_match.group(1)} {press_match.group(2).lower()}"

    # Protection rating (IP65, IP66, IP67, IP68)
    ip_match = re.search(r"\b(IP[56]\d)\b", text, re.I)
    if ip_match:
        specs["protection"] = ip_match.group(1).upper()

    # Frame / Mounting (IEC 132S, frame 112M, B3, B5)
    frame_match = re.search(r"\bframe(?:\s+size)?\s*[:=]?\s*([0-9]{2,3}[SML]{1,2})\b", text, re.I)
    if frame_match:
        specs["frame"] = frame_match.group(1).upper()
    mount_match = re.search(r"\b(B3|B5|B14|B35)\b", text)
    if mount_match:
        specs["mounting"] = mount_match.group(1).upper()

    # Serial number
    sn_match = re.search(r"\b(?:serial\s*(?:no|number)|s/n)\s*[:=#-]?\s*([A-Z0-9][A-Z0-9\-/]{3,30})\b", text, re.I)
    if sn_match:
        specs["serial_number"] = sn_match.group(1)

    return specs


def run_rule_based_identification(
    *,
    description: str,
    known_context: Optional[KnownContext] = None,
    has_images: bool = False,
    provider_status: ProviderStatus = "missing_api_key",
    fallback_reason: Optional[str] = None,
    current_extraction: Optional[CurrentExtractionState] = None,
    answers: Optional[list[ClarificationAnswerInput]] = None,
    previously_asked_fields: Optional[list[str]] = None,
) -> IdentificationResponse:
    evidence: list[FieldEvidence] = list(current_extraction.evidence) if current_extraction else []
    answered_fields: set[str] = {f for f in (previously_asked_fields or [])}

    # Combine description + any free-text answers for supplementary pattern scanning
    combined_answer_text = " ".join(a.answer for a in (answers or []))
    scan_text = f"{description}\n{combined_answer_text}".strip()

    # Start from current_extraction -> known_context -> rule-based extraction
    category: Optional[ComponentCategory] = (
        (current_extraction.category if current_extraction else None)
        or (known_context.category if known_context else None)
    )
    component_name: Optional[str] = (
        (current_extraction.component_name if current_extraction else None)
        or (known_context.component_name if known_context else None)
    )
    manufacturer: Optional[str] = (
        (current_extraction.manufacturer if current_extraction else None)
        or (known_context.manufacturer if known_context else None)
    )
    part_number: Optional[str] = (
        (current_extraction.part_number if current_extraction else None)
        or (known_context.part_number if known_context else None)
    )
    quantity: Optional[int] = (
        (current_extraction.quantity if current_extraction else None)
        or (known_context.quantity if known_context else None)
    )
    specs: dict[str, Any] = {}
    if known_context and known_context.specifications:
        specs.update(known_context.specifications)
    if current_extraction and current_extraction.extracted_specifications:
        specs.update(current_extraction.extracted_specifications)

    # Record user-provided known_context evidence if fresh run
    if known_context and not current_extraction:
        for attr in ("category", "component_name", "manufacturer", "part_number", "quantity"):
            val = getattr(known_context, attr)
            if val is not None:
                evidence.append(
                    FieldEvidence(
                        field=attr,
                        value=val,
                        source="USER_PROVIDED",
                        confidence=1.0,
                        rationale="Explicitly supplied in structured request fields.",
                    )
                )

    # Apply structured clarification answers explicitly first so user answers always win
    valid_categories = {"Bearing", "Motor", "Sensor", "Belt", "Valve", "Switch", "Other"}
    if answers:
        for ans in answers:
            text_val = ans.answer.strip()
            target = (ans.field or "").strip()
            if target:
                answered_fields.add(target)

            if target == "category":
                matched_cat = next(
                    (c for c in valid_categories if c.lower() in text_val.lower()),
                    None,
                )
                if matched_cat:
                    category = matched_cat  # type: ignore[assignment]
                    evidence.append(
                        FieldEvidence(
                            field="category",
                            value=category,
                            source="CLARIFICATION_ANSWER",
                            confidence=0.98,
                            rationale="Provided directly by user in clarification response.",
                        )
                    )
            elif target == "component_name":
                component_name = text_val
                evidence.append(
                    FieldEvidence(
                        field="component_name",
                        value=component_name,
                        source="CLARIFICATION_ANSWER",
                        confidence=0.98,
                        rationale="Provided directly by user in clarification response.",
                    )
                )
            elif target == "manufacturer":
                detected_mfr = _extract_manufacturer(text_val) or text_val
                if detected_mfr.lower() not in {"unknown", "not visible", "none", "n/a", "no"}:
                    manufacturer = detected_mfr
                    evidence.append(
                        FieldEvidence(
                            field="manufacturer",
                            value=manufacturer,
                            source="CLARIFICATION_ANSWER",
                            confidence=0.95,
                            rationale="Provided directly by user in clarification response.",
                        )
                    )
            elif target == "part_number":
                if text_val.lower() not in {"unknown", "not visible", "none", "n/a", "no"}:
                    extracted_pn = _extract_part_number(text_val, manufacturer, category) or text_val
                    part_number = extracted_pn
                    evidence.append(
                        FieldEvidence(
                            field="part_number",
                            value=part_number,
                            source="CLARIFICATION_ANSWER",
                            confidence=0.95,
                            rationale="Provided directly by user in clarification response.",
                        )
                    )
            elif target == "quantity":
                m_qty = re.search(r"(\d+)", text_val)
                parsed_q = int(m_qty.group(1)) if m_qty else _extract_quantity(text_val)
                if parsed_q and parsed_q >= 1:
                    quantity = parsed_q
                    evidence.append(
                        FieldEvidence(
                            field="quantity",
                            value=quantity,
                            source="CLARIFICATION_ANSWER",
                            confidence=1.0,
                            rationale="Provided directly by user in clarification response.",
                        )
                    )
            elif target.startswith("specifications."):
                spec_key = target.split("specifications.", 1)[1]
                if text_val.lower() not in {"unknown", "not visible", "none", "n/a", "no"}:
                    specs[spec_key] = text_val
                    # If user supplied bearing suffix like "2RS1" and base part_number is "6205", keep spec and enrich
                    evidence.append(
                        FieldEvidence(
                            field=target,
                            value=text_val,
                            source="CLARIFICATION_ANSWER",
                            confidence=0.95,
                            rationale="Provided directly by user in clarification response.",
                        )
                    )

    # Rule-based deterministic extraction for any still-unknown fields
    det_cat, det_name = _extract_category_and_name(scan_text)
    if category is None and det_cat is not None:
        category = det_cat
        evidence.append(
            FieldEvidence(
                field="category",
                value=category,
                source="RULE_BASED",
                confidence=0.88,
                rationale="Matched explicit industrial component category keyword in text.",
            )
        )
    if component_name is None and det_name is not None:
        component_name = det_name
        evidence.append(
            FieldEvidence(
                field="component_name",
                value=component_name,
                source="RULE_BASED",
                confidence=0.82,
                rationale="Matched component phrase in user breakdown description.",
            )
        )

    det_mfr = _extract_manufacturer(scan_text)
    if manufacturer is None and det_mfr is not None:
        manufacturer = det_mfr
        evidence.append(
            FieldEvidence(
                field="manufacturer",
                value=manufacturer,
                source="USER_PROVIDED",
                confidence=0.92,
                rationale=f"Explicitly mentioned manufacturer '{manufacturer}' in text.",
            )
        )

    det_pn = _extract_part_number(scan_text, manufacturer, category)
    if part_number is None and det_pn is not None:
        part_number = det_pn
        evidence.append(
            FieldEvidence(
                field="part_number",
                value=part_number,
                source="USER_PROVIDED",
                confidence=0.86,
                rationale=f"Extracted explicit part number / marking token '{part_number}' from text.",
            )
        )

    det_qty = _extract_quantity(scan_text)
    if quantity is None and det_qty is not None:
        quantity = det_qty
        evidence.append(
            FieldEvidence(
                field="quantity",
                value=quantity,
                source="USER_PROVIDED",
                confidence=0.95,
                rationale=f"Extracted requested quantity ({quantity}) from text.",
            )
        )

    det_specs = extract_technical_specifications(scan_text)
    for k, v in det_specs.items():
        if k not in specs:
            specs[k] = v
            evidence.append(
                FieldEvidence(
                    field=f"specifications.{k}",
                    value=v,
                    source="RULE_BASED",
                    confidence=0.85,
                    rationale=f"Parsed explicit technical unit/rating '{v}' from text.",
                )
            )

    if known_context:
        if known_context.machine_name and "machine_name" not in specs:
            specs["machine_name"] = known_context.machine_name
        if known_context.machine_model and "machine_model" not in specs:
            specs["machine_model"] = known_context.machine_model

    missing_specs, clarification_questions = evaluate_missing_and_clarifications(
        category=category,
        component_name=component_name,
        manufacturer=manufacturer,
        part_number=part_number,
        quantity=quantity,
        specs=specs,
        has_images=has_images,
        answered_fields=answered_fields,
    )

    # Conservative deterministic confidence score
    score = 0.15
    if category:
        score += 0.25
    if component_name:
        score += 0.10
    if manufacturer:
        score += 0.15
    if part_number:
        score += 0.20
    if specs:
        score += min(0.10, 0.03 * len(specs))
    if not missing_specs:
        score += 0.05
    if has_images and provider_status != "ok":
        # Visual content could not be inspected by vision AI in fallback mode
        score = min(score, 0.78)
    confidence = round(min(score, 0.88), 2)

    reason_msg = fallback_reason or "Used deterministic rule-based extraction."
    if has_images:
        reason_msg = (
            f"{reason_msg} Attached image(s) were not visually inspected because no live vision AI "
            "provider was active; please verify markings manually."
        )

    return IdentificationResponse(
        identification_source="RULE_BASED",
        provider_status=provider_status,
        provider_name=None,
        model_name=None,
        fallback_reason=reason_msg,
        component_name=component_name,
        category=category,
        manufacturer=manufacturer,
        part_number=part_number,
        quantity=quantity,
        extracted_specifications=specs,
        missing_specifications=missing_specs,
        confidence=confidence,
        evidence=evidence,
        alternative_candidates=[],
        clarification_questions=clarification_questions,
    )
