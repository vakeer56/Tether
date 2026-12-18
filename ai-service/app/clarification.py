import re
from typing import Any, Optional
from app.schemas import ClarificationQuestion, ComponentCategory

# Category-specific technical specification checklists and smart clarification templates.
# Each entry maps: (field_key, display_label, spec_aliases, question_text, reason, priority)
CATEGORY_RULES: dict[str, list[tuple[str, str, list[str], str, str, str]]] = {
    "Bearing": [
        (
            "part_number",
            "Complete bearing designation / part number",
            ["part_number", "designation"],
            "Can you provide a clear close-up photo or transcription of the engraved number on the bearing ring?",
            "Exact bearing series and suffix determine bore, outer diameter, load type, and sealing.",
            "high",
        ),
        (
            "specifications.seal_or_suffix",
            "Seal/shield and clearance suffix (e.g., 2RS, ZZ, C3)",
            ["seal", "seal_type", "suffix", "seal_or_suffix", "clearance", "shield"],
            "What is the complete model suffix on the bearing (such as 2RS rubber seal, ZZ metal shield, or C3 internal clearance)?",
            "An open bearing or wrong seal/clearance suffix can fail prematurely on high-speed spindles.",
            "high",
        ),
        (
            "specifications.inner_diameter",
            "Inner diameter (bore) in mm",
            ["inner_diameter", "inner_diameter_mm", "bore", "bore_mm", "id"],
            "What is the shaft/inner diameter (bore) of the bearing in millimeters?",
            "Required to verify shaft fit if the engraved part number is worn or incomplete.",
            "high",
        ),
        (
            "specifications.outer_diameter",
            "Outer diameter in mm",
            ["outer_diameter", "outer_diameter_mm", "od"],
            "What is the housing/outer diameter of the bearing in millimeters?",
            "Required to verify housing bore fit.",
            "medium",
        ),
        (
            "specifications.width",
            "Bearing width in mm",
            ["width", "width_mm", "thickness"],
            "What is the width (thickness) of the bearing in millimeters?",
            "Required to verify axial fit on the shaft and housing.",
            "medium",
        ),
        (
            "manufacturer",
            "Manufacturer",
            ["manufacturer"],
            "Is a bearing manufacturer marking visible (e.g., SKF, FAG, NSK, NTN, Timken)?",
            "Helps match precision grade and OEM equivalence.",
            "low",
        ),
    ],
    "Motor": [
        (
            "specifications.power_kw",
            "Rated power (kW or HP)",
            ["power_kw", "power_hp", "power"],
            "What is the motor's rated power (in kW or HP) shown on the motor nameplate?",
            "Undersized motors will trip under load; oversized motors may have incompatible frame dimensions.",
            "high",
        ),
        (
            "specifications.voltage",
            "Operating voltage and phase",
            ["voltage", "phase"],
            "What is the supply voltage and phase (e.g., 415V 3-phase AC, 230V single-phase, or DC)?",
            "Electrical supply compatibility is mandatory before energizing replacement motor.",
            "high",
        ),
        (
            "specifications.rpm",
            "Rated speed (RPM / pole count)",
            ["rpm", "speed_rpm", "poles"],
            "What is the rated speed in RPM (e.g., 1440 RPM / 4-pole or 2900 RPM / 2-pole)?",
            "Driven machine speed and torque depend directly on motor synchronous speed.",
            "high",
        ),
        (
            "specifications.frame_or_mounting",
            "IEC/NEMA frame size and mounting type",
            ["frame", "frame_size", "mounting", "frame_or_mounting", "shaft_diameter"],
            "Can you provide a photo of the motor nameplate or specify the frame size and mounting (e.g., IEC 132S, B3 foot or B5 flange) and shaft diameter?",
            "Frame size, foot/flange bolt pattern, and shaft diameter govern mechanical interchangeability.",
            "high",
        ),
        (
            "part_number",
            "Motor model / part number",
            ["part_number"],
            "What is the full model or ordering code printed on the motor nameplate?",
            "Allows exact OEM cross-referencing.",
            "medium",
        ),
    ],
    "Sensor": [
        (
            "specifications.sensor_type",
            "Sensing principle (inductive, photoelectric, capacitive, etc.)",
            ["sensor_type", "principle"],
            "What type of sensor is it (e.g., inductive proximity, photoelectric retro-reflective, through-beam, or capacitive)?",
            "Determines target material detection capability.",
            "high",
        ),
        (
            "specifications.output",
            "Electrical output configuration (PNP/NPN, NO/NC, or analog)",
            ["output", "output_type", "wiring"],
            "What output logic does the PLC/controller input expect (e.g., PNP NO, NPN NO, PNP NC, or 4–20 mA)?",
            "Mismatched PNP vs NPN polarity prevents PLC input detection.",
            "high",
        ),
        (
            "specifications.thread_or_housing",
            "Housing / thread size (e.g., M12, M18, M30, rectangular)",
            ["thread", "thread_size", "housing", "thread_or_housing", "mounting"],
            "What is the sensor mounting thread or body size (e.g., M8, M12, M18, M30 barrel, or rectangular block)?",
            "Required to fit existing bracket without re-machining.",
            "high",
        ),
        (
            "specifications.sensing_distance",
            "Sensing range / distance",
            ["sensing_distance", "range"],
            "What is the required sensing distance or range (e.g., 8mm, 16mm, or 0–4m)?",
            "Ensures reliable triggering without physical collision.",
            "medium",
        ),
        (
            "specifications.voltage",
            "Supply voltage",
            ["voltage", "supply_voltage"],
            "What is the sensor supply voltage (e.g., 10–30V DC or 24–240V AC)?",
            "Prevents electrical damage to sensor or input card.",
            "medium",
        ),
    ],
    "Belt": [
        (
            "specifications.belt_type",
            "Belt type (V-belt, synchronous timing belt, flat conveyor belt)",
            ["belt_type", "profile", "pitch"],
            "Is the failed belt a classical/wedge V-belt, a toothed synchronous timing belt, or a flat conveyor belt?",
            "Pulley groove vs toothed sprocket vs flat drum profiles are non-interchangeable.",
            "high",
        ),
        (
            "specifications.profile_or_pitch",
            "Cross-section profile or tooth pitch (e.g., A/B/SPA or HTD 8M)",
            ["profile", "pitch", "profile_or_pitch"],
            "What is the belt cross-section profile (e.g., A, B, C, SPA, SPB) or tooth pitch (e.g., 5M, 8M, 14M)?",
            "Must match pulley groove angle or sprocket tooth pitch.",
            "high",
        ),
        (
            "specifications.length",
            "Belt pitch/datum length",
            ["length", "pitch_length", "length_mm"],
            "What is the belt length (printed code such as B68 / 1120mm, or measured circumference in mm)?",
            "Required so drive tensioning adjustment stays within take-up travel.",
            "high",
        ),
        (
            "specifications.width",
            "Belt width in mm",
            ["width", "top_width", "width_mm"],
            "What is the belt top width in millimeters (especially critical for timing and conveyor belts)?",
            "Determines torque/load capacity and pulley tracking.",
            "medium",
        ),
    ],
    "Valve": [
        (
            "specifications.media_type",
            "Operating media (pneumatic, hydraulic, steam/water)",
            ["media", "media_type", "valve_type"],
            "Is this a pneumatic air valve, a hydraulic oil valve, or a process fluid/steam valve?",
            "Hydraulic and pneumatic valves operate at completely different pressures and sealing standards.",
            "high",
        ),
        (
            "specifications.function",
            "Port/position function (e.g., 5/2 monostable, 4/3 tandem, 2/2 NC)",
            ["function", "ways", "positions"],
            "What is the valve port/position configuration and actuation (e.g., 5/2 monostable solenoid, 5/3 closed-center, or 4/3 directional)?",
            "Controls actuator direction and fail-safe position on power loss.",
            "high",
        ),
        (
            "specifications.port_or_size",
            "Port thread or subplate size (e.g., G1/8, G1/4, NG6 / CETOP 3)",
            ["port_size", "size", "port_or_size", "subplate"],
            "What is the port thread size (e.g., G1/8, G1/4, 1/2 BSP) or manifold standard (e.g., NG6 / CETOP 3)?",
            "Required to connect existing fittings or subplate manifold.",
            "high",
        ),
        (
            "specifications.coil_voltage",
            "Solenoid coil voltage",
            ["coil_voltage", "voltage"],
            "If solenoid-operated, what is the coil voltage (e.g., 24V DC, 110V AC, or 230V AC)?",
            "Wrong coil voltage causes immediate coil burnout or failure to shift.",
            "high",
        ),
    ],
    "Switch": [
        (
            "specifications.switch_type",
            "Switch type (limit switch, emergency stop, proximity/pressure switch)",
            ["switch_type", "actuator"],
            "What type of switch and actuator mechanism failed (e.g., roller-lever limit switch, plunger limit switch, or 22mm mushroom E-stop)?",
            "Mechanical actuation geometry must engage the machine cam or panel cutout.",
            "high",
        ),
        (
            "specifications.contacts",
            "Contact arrangement (e.g., 1NO+1NC, 2NC)",
            ["contacts", "contact_configuration"],
            "What contact configuration is required (e.g., 1NO + 1NC snap-action, 2NC safety contacts)?",
            "Safety and interlock circuits require matching normally-open / normally-closed poles.",
            "high",
        ),
        (
            "specifications.mounting_or_protection",
            "Mounting dimensions and IP rating",
            ["mounting", "mounting_hole", "protection", "ip_rating", "mounting_or_protection"],
            "What is the mounting pattern or cutout size (e.g., 22mm panel hole, EN 50047 body) and required IP protection rating?",
            "Ensures physical fit and coolant/dust ingress protection.",
            "medium",
        ),
        (
            "part_number",
            "Switch catalog / part number",
            ["part_number"],
            "Can you read the catalog number printed on the switch body or provide a close-up photo?",
            "Speeds up exact contact block and head matching.",
            "medium",
        ),
    ],
    "Other": [
        (
            "component_name",
            "Specific component name and function",
            ["component_name"],
            "What is the specific name and mechanical/electrical role of the failed component on the machine?",
            "Required to classify the component for network matching.",
            "high",
        ),
        (
            "part_number",
            "Part number or engraved marking",
            ["part_number"],
            "Can you provide any visible part number, serial number, or upload a photo of the component and machine nameplate?",
            "Direct markings provide the most reliable compatibility check.",
            "high",
        ),
        (
            "specifications.dimensions_or_ratings",
            "Critical mounting dimensions and ratings",
            ["dimensions", "voltage", "power_kw", "pressure", "dimensions_or_ratings"],
            "What are the critical physical mounting dimensions and electrical/pressure ratings needed for a drop-in replacement?",
            "Prevents incompatible mechanical or electrical substitutions.",
            "high",
        ),
    ],
}

BEARING_BASE_ONLY_RE = re.compile(r"^\d{3,5}$")


def _has_value(val: Any) -> bool:
    if val is None:
        return False
    if isinstance(val, str):
        return bool(val.strip()) and val.strip().lower() not in {"unknown", "n/a", "none", "null"}
    if isinstance(val, (list, dict)):
        return len(val) > 0
    return True


def _field_is_present(
    field_key: str,
    aliases: list[str],
    top_level: dict[str, Any],
    specs: dict[str, Any],
) -> bool:
    # Special rule for Bearing suffix: if part_number has suffix (e.g., 6207-2RS1 or 7206-B-TVP), suffix is known!
    if field_key == "specifications.seal_or_suffix":
        pn = str(top_level.get("part_number") or "").strip()
        if pn and not BEARING_BASE_ONLY_RE.match(pn) and any(ch in pn for ch in ("-", "/", "Z", "RS", "TVP", "C3", "2Z")):
            return True

    # Special rule for Bearing dimensions: if complete full part number with suffix is already known,
    # dimensions are lower-urgency unless bore/OD/width are completely absent; still check specs directly.
    if not field_key.startswith("specifications."):
        if _has_value(top_level.get(field_key)):
            return True

    lowered_specs = {k.lower(): v for k, v in specs.items()}
    for alias in aliases:
        if _has_value(lowered_specs.get(alias.lower())):
            return True
    return False


def evaluate_missing_and_clarifications(
    *,
    category: Optional[ComponentCategory],
    component_name: Optional[str],
    manufacturer: Optional[str],
    part_number: Optional[str],
    quantity: Optional[int],
    specs: dict[str, Any],
    has_images: bool = False,
    answered_fields: Optional[set[str]] = None,
    existing_ai_questions: Optional[list[ClarificationQuestion]] = None,
    max_questions: int = 5,
) -> tuple[list[str], list[ClarificationQuestion]]:
    answered = {f.lower() for f in (answered_fields or set())}
    top_level = {
        "category": category,
        "component_name": component_name,
        "manufacturer": manufacturer,
        "part_number": part_number,
        "quantity": quantity,
    }

    missing: list[str] = []
    questions: list[ClarificationQuestion] = []
    seen_fields: set[str] = set()

    if not _has_value(category):
        missing.append("Component category")
        if "category" not in answered:
            questions.append(
                ClarificationQuestion(
                    question_id="q_category",
                    field="category",
                    question=(
                        "Which category best describes the failed component "
                        "(Bearing, Motor, Sensor, Belt, Valve, Switch, or Other)?"
                    ),
                    reason="Category classification is required to apply the right compatibility checks.",
                    priority="high",
                )
            )
            seen_fields.add("category")

    if not _has_value(quantity):
        missing.append("Required quantity")
        if "quantity" not in answered:
            questions.append(
                ClarificationQuestion(
                    question_id="q_quantity",
                    field="quantity",
                    question="How many replacement units are urgently required?",
                    reason="Supplier matching must verify sufficient available stock.",
                    priority="high",
                )
            )
            seen_fields.add("quantity")

    effective_cat = category if category in CATEGORY_RULES else "Other"
    for field_key, label, aliases, q_text, reason, priority in CATEGORY_RULES[effective_cat]:
        if _field_is_present(field_key, aliases, top_level, specs):
            continue

        # If an exact bearing part number + suffix is already known (e.g., 6207-2RS1),
        # standard ISO bore/OD/width are standard catalog dimensions — don't nag as high-priority blockers.
        if (
            effective_cat == "Bearing"
            and field_key in {"specifications.inner_diameter", "specifications.outer_diameter", "specifications.width"}
            and _has_value(part_number)
            and not BEARING_BASE_ONLY_RE.match(str(part_number).strip())
        ):
            continue

        missing.append(label)

        if field_key.lower() in answered or field_key in seen_fields:
            continue

        adapted_question = q_text
        if has_images and "photo" in adapted_question.lower() and field_key == "part_number":
            adapted_question = (
                "What is the exact engraved part number or nameplate code on the component "
                "(including all prefixes and suffixes)?"
            )

        q_id = "q_" + field_key.replace("specifications.", "").replace(".", "_")
        questions.append(
            ClarificationQuestion(
                question_id=q_id,
                field=field_key,
                question=adapted_question,
                reason=reason,
                priority=priority,  # type: ignore[arg-type]
            )
        )
        seen_fields.add(field_key)

    # Merge any additional non-duplicate AI-generated questions
    if existing_ai_questions:
        for ai_q in existing_ai_questions:
            norm_field = ai_q.field.strip()
            if (
                norm_field in seen_fields
                or norm_field.lower() in answered
                or _field_is_present(norm_field, [norm_field.replace("specifications.", "")], top_level, specs)
            ):
                continue
            questions.append(ai_q)
            seen_fields.add(norm_field)

    # Sort high -> medium -> low and cap at max_questions
    priority_rank = {"high": 0, "medium": 1, "low": 2}
    questions.sort(key=lambda q: priority_rank.get(q.priority, 1))
    return missing, questions[:max_questions]
