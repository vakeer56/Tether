import { INVENTORY_CATEGORIES } from '../../models/InventoryItem.js';

const MANUFACTURER_ALIASES = new Map([
  ['skf', 'SKF'],
  ['fag', 'FAG'],
  ['schaeffler fag', 'FAG'],
  ['schaeffler', 'FAG'],
  ['ina', 'INA'],
  ['nsk', 'NSK'],
  ['ntn', 'NTN'],
  ['timken', 'Timken'],
  ['koyo', 'Koyo'],
  ['jtekt', 'Koyo'],
  ['nachi', 'Nachi'],
  ['siemens', 'Siemens'],
  ['siemens ag', 'Siemens'],
  ['abb', 'ABB'],
  ['asea brown boveri', 'ABB'],
  ['weg', 'WEG'],
  ['kirloskar', 'Kirloskar'],
  ['crompton', 'Crompton'],
  ['bharat bijlee', 'Bharat Bijlee'],
  ['omron', 'Omron'],
  ['sick', 'Sick'],
  ['ifm', 'IFM'],
  ['ifm electronic', 'IFM'],
  ['balluff', 'Balluff'],
  ['pepperl fuchs', 'Pepperl+Fuchs'],
  ['pepperl+fuchs', 'Pepperl+Fuchs'],
  ['keyence', 'Keyence'],
  ['turck', 'Turck'],
  ['gates', 'Gates'],
  ['fenner', 'Fenner'],
  ['optibelt', 'Optibelt'],
  ['contitech', 'ContiTech'],
  ['continental', 'ContiTech'],
  ['mitsuboshi', 'Mitsuboshi'],
  ['festo', 'Festo'],
  ['smc', 'SMC'],
  ['yuken', 'Yuken'],
  ['bosch rexroth', 'Bosch Rexroth'],
  ['rexroth', 'Bosch Rexroth'],
  ['parker', 'Parker'],
  ['parker hannifin', 'Parker'],
  ['danfoss', 'Danfoss'],
  ['eaton', 'Eaton'],
  ['vickers', 'Vickers'],
  ['asco', 'ASCO'],
  ['norgren', 'Norgren'],
  ['schneider', 'Schneider Electric'],
  ['schneider electric', 'Schneider Electric'],
  ['telemecanique', 'Schneider Electric'],
  ['allen bradley', 'Allen-Bradley'],
  ['allen-bradley', 'Allen-Bradley'],
  ['rockwell automation', 'Allen-Bradley'],
  ['honeywell', 'Honeywell'],
  ['pilz', 'Pilz'],
  ['schmersal', 'Schmersal'],
  ['fanuc', 'Fanuc'],
  ['mitsubishi', 'Mitsubishi'],
  ['mitsubishi electric', 'Mitsubishi'],
]);

const LEGAL_SUFFIX_RE = /\b(?:pvt\.?\s*ltd\.?|private\s+limited|limited|ltd\.?|inc\.?|corp\.?|corporation|gmbh|ag|llc|co\.?)\b/gi;

const CATEGORY_ALIASES = new Map([
  ['bearing', 'Bearing'],
  ['bearings', 'Bearing'],
  ['ball bearing', 'Bearing'],
  ['spindle bearing', 'Bearing'],
  ['motor', 'Motor'],
  ['motors', 'Motor'],
  ['electric motor', 'Motor'],
  ['induction motor', 'Motor'],
  ['sensor', 'Sensor'],
  ['sensors', 'Sensor'],
  ['proximity sensor', 'Sensor'],
  ['belt', 'Belt'],
  ['belts', 'Belt'],
  ['v-belt', 'Belt'],
  ['timing belt', 'Belt'],
  ['valve', 'Valve'],
  ['valves', 'Valve'],
  ['solenoid valve', 'Valve'],
  ['switch', 'Switch'],
  ['switches', 'Switch'],
  ['limit switch', 'Switch'],
  ['other', 'Other'],
]);

const SPEC_KEY_ALIASES = {
  // Bearing
  id: 'inner_diameter',
  bore: 'inner_diameter',
  bore_mm: 'inner_diameter',
  inner_diameter_mm: 'inner_diameter',
  innerdiameter: 'inner_diameter',
  inner_diameter: 'inner_diameter',
  od: 'outer_diameter',
  outer_diameter_mm: 'outer_diameter',
  outerdiameter: 'outer_diameter',
  outer_diameter: 'outer_diameter',
  width_mm: 'width',
  top_width: 'width',
  thickness: 'width',
  width: 'width',
  seal: 'seal_type',
  seal_type: 'seal_type',
  seal_or_suffix: 'seal_type',
  shield: 'seal_type',
  clearance: 'clearance',
  contact_angle: 'contact_angle',

  // Motor
  power: 'power_kw',
  rated_power: 'power_kw',
  power_kw: 'power_kw',
  power_hp: 'power_hp',
  voltage: 'voltage',
  rated_voltage: 'voltage',
  supply_voltage: 'voltage',
  coil_voltage: 'coil_voltage',
  rpm: 'rpm',
  speed: 'rpm',
  speed_rpm: 'rpm',
  phase: 'phase',
  phases: 'phase',
  frame: 'frame',
  frame_size: 'frame',
  mounting: 'mounting',
  mounting_type: 'mounting',
  mounting_hole: 'mounting_hole',

  // Sensor
  sensor_type: 'sensor_type',
  principle: 'sensor_type',
  output: 'output',
  output_type: 'output',
  wiring: 'output',
  sensing_distance: 'sensing_distance',
  sensing_range: 'sensing_distance',
  range: 'sensing_distance',
  thread: 'thread',
  thread_size: 'thread',
  housing: 'thread',

  // Belt
  belt_type: 'belt_type',
  profile: 'profile',
  section: 'profile',
  pitch: 'pitch',
  length: 'length',
  pitch_length: 'length',
  datum_length: 'length',
  length_mm: 'length',
  teeth: 'teeth',

  // Valve
  media: 'media_type',
  media_type: 'media_type',
  valve_type: 'media_type',
  function: 'function',
  ways: 'function',
  port_size: 'port_size',
  port: 'port_size',
  size: 'port_size',
  subplate: 'port_size',
  pressure: 'pressure',
  operating_pressure: 'pressure',
  max_pressure_bar: 'pressure',

  // Switch
  switch_type: 'switch_type',
  actuator: 'switch_type',
  current: 'current_rating',
  current_rating: 'current_rating',
  contacts: 'contacts',
  contact_configuration: 'contacts',
  protection: 'protection',
  ip_rating: 'protection',

  // Documented compatibility metadata
  compatible_part_numbers: 'compatible_part_numbers',
  cross_references: 'compatible_part_numbers',
  approved_alternatives: 'compatible_part_numbers',
  equivalent_part_numbers: 'compatible_part_numbers',
};

export function normalizeText(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

export function normalizeManufacturer(name) {
  const cleaned = normalizeText(name)
    .replace(LEGAL_SUFFIX_RE, '')
    .replace(/[.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!cleaned) return '';
  return MANUFACTURER_ALIASES.get(cleaned) || normalizeText(name);
}

export function normalizeCategory(category) {
  const cleaned = normalizeText(category).toLowerCase();
  if (!cleaned) return null;
  if (CATEGORY_ALIASES.has(cleaned)) return CATEGORY_ALIASES.get(cleaned);
  const direct = INVENTORY_CATEGORIES.find((c) => c.toLowerCase() === cleaned);
  return direct || null;
}

/**
 * Normalizes a part number while preserving meaningful variant/seal/clearance suffixes.
 * Collapses whitespace around hyphens/slashes so "6205 2RS" -> "6205-2RS",
 * but NEVER strips suffixes so "6205", "6205-2RS", and "6205-ZZ" stay distinct.
 */
export function normalizePartNumber(partNumber) {
  const raw = normalizeText(partNumber).toUpperCase();
  if (!raw) return '';
  return raw
    .replace(/\s*([-_/])\s*/g, '$1')
    .replace(/^(\d{3,5})\s+([A-Z0-9]{1,8})$/, '$1-$2')
    .replace(/\s+/g, '-')
    .replace(/^[-/.,;:]+|[-/.,;:]+$/g, '');
}

/**
 * Parses ISO/metric bearing designation tokens to separate base series from sealing/shield/clearance suffixes.
 * Example: "6205-2RS1" -> { base: "6205", suffix: "2RS1", sealFamily: "contact_rubber_seal", clearance: null }
 */
export function parseBearingDesignation(partNumber) {
  const norm = normalizePartNumber(partNumber);
  if (!norm) {
    return { normalized: '', base: '', suffix: '', sealFamily: null, clearance: null };
  }

  const m = norm.match(/^([3567]\d{3,4})(?:[-]?([A-Z0-9/-]+))?$/);
  if (!m) {
    return { normalized: norm, base: norm, suffix: '', sealFamily: null, clearance: null };
  }

  const base = m[1];
  const suffix = (m[2] || '').replace(/^-+/, '');

  let sealFamily = null;
  if (/(?:2RS\d*|2RSR|DDU|LLU|\bRS\b)/.test(suffix)) {
    sealFamily = 'contact_rubber_seal';
  } else if (/(?:2Z|ZZ|\bZ\b)/.test(suffix)) {
    sealFamily = 'metal_shield';
  } else if (/2RZ/.test(suffix)) {
    sealFamily = 'non_contact_rubber_seal';
  }

  let clearance = null;
  const clMatch = suffix.match(/\b(C[12345N])\b|(C[12345])$/);
  if (clMatch) {
    clearance = clMatch[1] || clMatch[2];
  }

  return { normalized: norm, base, suffix, sealFamily, clearance };
}

/**
 * Parses physical dimension / unit measurements into a canonical SI/metric value.
 * Supports length (mm, cm, m, in), power (kW, W, HP), pressure (bar, psi, MPa, kPa),
 * voltage (V, VAC, VDC, ranges), speed (RPM), and current (A, mA).
 */
export function parseMeasurement(rawValue, expectedDomain = 'generic') {
  if (rawValue === null || rawValue === undefined) return null;

  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return {
      value: rawValue,
      unit: expectedDomain === 'power' ? 'kW' : expectedDomain === 'pressure' ? 'bar' : '',
      domain: expectedDomain,
      raw: String(rawValue),
    };
  }

  const str = normalizeText(rawValue);
  if (!str) return null;

  // Voltage range e.g. "10-30VDC" or "24V DC"
  const voltRange = str.match(/^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*V(?:\s*(AC|DC))?$/i);
  if (voltRange) {
    return {
      min: Number(voltRange[1]),
      max: Number(voltRange[2]),
      currentType: (voltRange[3] || '').toUpperCase() || null,
      unit: 'V',
      domain: 'voltage',
      raw: str,
    };
  }

  const voltSingle = str.match(/^(\d+(?:\.\d+)?)\s*V(?:\s*(AC|DC))?$/i);
  if (voltSingle || (expectedDomain === 'voltage' && /^\d+(?:\.\d+)?$/.test(str))) {
    const val = voltSingle ? Number(voltSingle[1]) : Number(str);
    const cType = voltSingle && voltSingle[2] ? voltSingle[2].toUpperCase() : null;
    return {
      value: val,
      currentType: cType,
      unit: 'V',
      domain: 'voltage',
      raw: str,
    };
  }

  // Length: mm, cm, m, inch
  const lenMatch = str.match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches)$/i);
  if (lenMatch || (expectedDomain === 'length' && /^\d+(?:\.\d+)?$/.test(str))) {
    const num = lenMatch ? Number(lenMatch[1]) : Number(str);
    const u = lenMatch ? lenMatch[2].toLowerCase() : 'mm';
    let mm = num;
    if (u === 'cm') mm = num * 10;
    else if (u === 'm') mm = num * 1000;
    else if (u.startsWith('in')) mm = num * 25.4;
    return { value: Number(mm.toFixed(4)), unit: 'mm', domain: 'length', raw: str };
  }

  // Power: kW, W, HP
  const pwrMatch = str.match(/^(\d+(?:\.\d+)?)\s*(kw|w|hp)$/i);
  if (pwrMatch) {
    const num = Number(pwrMatch[1]);
    const u = pwrMatch[2].toLowerCase();
    let kw = num;
    if (u === 'w') kw = num / 1000;
    else if (u === 'hp') kw = num * 0.7457;
    return { value: Number(kw.toFixed(4)), unit: 'kW', domain: 'power', raw: str };
  }

  // Pressure: bar, psi, MPa, kPa
  const pressMatch = str.match(/^(\d+(?:\.\d+)?)\s*(bar|psi|mpa|kpa)$/i);
  if (pressMatch) {
    const num = Number(pressMatch[1]);
    const u = pressMatch[2].toLowerCase();
    let bar = num;
    if (u === 'psi') bar = num * 0.0689476;
    else if (u === 'mpa') bar = num * 10;
    else if (u === 'kpa') bar = num / 100;
    return { value: Number(bar.toFixed(4)), unit: 'bar', domain: 'pressure', raw: str };
  }

  // Current: A, mA
  const curMatch = str.match(/^(\d+(?:\.\d+)?)\s*(ma|a|amp|amps)$/i);
  if (curMatch) {
    const num = Number(curMatch[1]);
    const u = curMatch[2].toLowerCase();
    const amps = u === 'ma' ? num / 1000 : num;
    return { value: Number(amps.toFixed(4)), unit: 'A', domain: 'current', raw: str };
  }

  // RPM
  const rpmMatch = str.match(/^(\d+(?:\.\d+)?)\s*rpm$/i);
  if (rpmMatch || (expectedDomain === 'rpm' && /^\d+(?:\.\d+)?$/.test(str))) {
    const num = rpmMatch ? Number(rpmMatch[1]) : Number(str);
    return { value: num, unit: 'RPM', domain: 'rpm', raw: str };
  }

  return null;
}

export function normalizeSpecifications(rawSpecs = {}) {
  if (!rawSpecs || typeof rawSpecs !== 'object' || Array.isArray(rawSpecs)) {
    return {};
  }

  const normalized = {};
  for (const [rawKey, rawVal] of Object.entries(rawSpecs)) {
    if (rawVal === null || rawVal === undefined || rawVal === '') continue;
    const keySlug = String(rawKey).trim().toLowerCase().replace(/\s+/g, '_');
    const canonicalKey = SPEC_KEY_ALIASES[keySlug] || keySlug;

    if (canonicalKey === 'compatible_part_numbers') {
      const list = Array.isArray(rawVal)
        ? rawVal
        : String(rawVal)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
      normalized[canonicalKey] = list.map((pn) => normalizePartNumber(pn)).filter(Boolean);
      continue;
    }

    normalized[canonicalKey] = typeof rawVal === 'string' ? normalizeText(rawVal) : rawVal;
  }

  return normalized;
}

/**
 * Compares two specification values for compatibility (unit-aware and domain-aware).
 * Returns { comparable, matches, reason }
 */
export function compareSpecificationValues(specKey, reqVal, itemVal) {
  if (reqVal === undefined || reqVal === null || reqVal === '') {
    return { comparable: false, matches: true, reason: 'Not specified in request' };
  }
  if (itemVal === undefined || itemVal === null || itemVal === '') {
    return { comparable: false, matches: null, reason: 'Missing on candidate inventory item' };
  }

  // Length dimensions
  if (['inner_diameter', 'outer_diameter', 'width', 'length', 'sensing_distance'].includes(specKey)) {
    const a = parseMeasurement(reqVal, 'length');
    const b = parseMeasurement(itemVal, 'length');
    if (a && b && a.value !== undefined && b.value !== undefined) {
      const diff = Math.abs(a.value - b.value);
      const matches = diff <= 0.05;
      return {
        comparable: true,
        matches,
        reason: matches
          ? `Converted metric match (${a.value}mm == ${b.value}mm)`
          : `Dimension mismatch (${a.raw} [${a.value}mm] vs ${b.raw} [${b.value}mm])`,
      };
    }
    // Range string like "0-4m"
    const sA = normalizeText(reqVal).toLowerCase().replace(/\s+/g, '');
    const sB = normalizeText(itemVal).toLowerCase().replace(/\s+/g, '');
    const matches = sA === sB;
    return {
      comparable: true,
      matches,
      reason: matches ? 'Exact range match' : `Range mismatch (${reqVal} vs ${itemVal})`,
    };
  }

  // Voltage (supports single value vs range e.g. 24VDC inside 10-30VDC, and AC/DC conflict)
  if (specKey === 'voltage' || specKey === 'coil_voltage') {
    const a = parseMeasurement(reqVal, 'voltage');
    const b = parseMeasurement(itemVal, 'voltage');
    if (a && b) {
      if (a.currentType && b.currentType && a.currentType !== b.currentType) {
        return {
          comparable: true,
          matches: false,
          reason: `Voltage type conflict (${a.raw} vs ${b.raw})`,
        };
      }
      // Single request voltage within supplier operating range
      if (a.value !== undefined && b.min !== undefined && b.max !== undefined) {
        const matches = a.value >= b.min && a.value <= b.max;
        return {
          comparable: true,
          matches,
          reason: matches
            ? `${a.raw} is within ${b.raw}`
            : `Voltage ${a.raw} outside ${b.raw}`,
        };
      }
      if (b.value !== undefined && a.min !== undefined && a.max !== undefined) {
        const matches = b.value >= a.min && b.value <= a.max;
        return {
          comparable: true,
          matches,
          reason: matches
            ? `${b.raw} is within ${a.raw}`
            : `Voltage ${b.raw} outside ${a.raw}`,
        };
      }
      if (a.min !== undefined && b.min !== undefined) {
        const matches = a.min === b.min && a.max === b.max;
        return {
          comparable: true,
          matches,
          reason: matches ? `Matching voltage range ${a.raw}` : `Voltage range mismatch (${a.raw} vs ${b.raw})`,
        };
      }
      if (a.value !== undefined && b.value !== undefined) {
        const matches = Math.abs(a.value - b.value) <= Math.max(5, a.value * 0.05);
        return {
          comparable: true,
          matches,
          reason: matches ? `Compatible voltage (${a.raw} vs ${b.raw})` : `Voltage conflict (${a.raw} vs ${b.raw})`,
        };
      }
    }
  }

  // Power
  if (specKey === 'power_kw' || specKey === 'power_hp') {
    const a = parseMeasurement(
      typeof reqVal === 'number' && specKey === 'power_hp' ? `${reqVal}HP` : reqVal,
      'power'
    );
    const b = parseMeasurement(
      typeof itemVal === 'number' && specKey === 'power_hp' ? `${itemVal}HP` : itemVal,
      'power'
    );
    if (a && b) {
      const matches = Math.abs(a.value - b.value) <= Math.max(0.05, a.value * 0.03);
      return {
        comparable: true,
        matches,
        reason: matches
          ? `Rated power matches (${a.value}kW == ${b.value}kW)`
          : `Power rating conflict (${a.raw} vs ${b.raw})`,
      };
    }
  }

  // Pressure (item max_pressure >= required operating pressure if numeric, or exact check)
  if (specKey === 'pressure') {
    const a = parseMeasurement(reqVal, 'pressure');
    const b = parseMeasurement(itemVal, 'pressure');
    if (a && b) {
      // Candidate valve rated >= required system pressure is compatible; lower rated is incompatible!
      const matches = b.value >= a.value - 0.1;
      return {
        comparable: true,
        matches,
        reason: matches
          ? `Pressure rating ${b.raw} satisfies ${a.raw}`
          : `Insufficient pressure rating (${b.raw} < ${a.raw})`,
      };
    }
  }

  // RPM (within 3% slip tolerance, e.g. 1440 vs 1450 RPM 4-pole motor)
  if (specKey === 'rpm') {
    const a = parseMeasurement(reqVal, 'rpm');
    const b = parseMeasurement(itemVal, 'rpm');
    if (a && b) {
      const matches = Math.abs(a.value - b.value) <= Math.max(30, a.value * 0.04);
      return {
        comparable: true,
        matches,
        reason: matches
          ? `Speed rating matches (${a.value} RPM vs ${b.value} RPM)`
          : `Speed mismatch (${a.value} RPM vs ${b.value} RPM)`,
      };
    }
  }

  // Current rating (candidate >= required)
  if (specKey === 'current_rating') {
    const a = parseMeasurement(reqVal, 'current');
    const b = parseMeasurement(itemVal, 'current');
    if (a && b) {
      const matches = b.value >= a.value - 0.01;
      return {
        comparable: true,
        matches,
        reason: matches
          ? `Current rating ${b.raw} meets/exceeds ${a.raw}`
          : `Insufficient current rating (${b.raw} < ${a.raw})`,
      };
    }
  }

  // Bearing seal type comparison (using seal families)
  if (specKey === 'seal_type') {
    const pA = parseBearingDesignation(`6200-${reqVal}`);
    const pB = parseBearingDesignation(`6200-${itemVal}`);
    if (pA.sealFamily && pB.sealFamily) {
      const matches = pA.sealFamily === pB.sealFamily;
      return {
        comparable: true,
        matches,
        reason: matches
          ? `Compatible sealing type (${reqVal} / ${itemVal})`
          : `Incompatible sealing type (${reqVal} [${pA.sealFamily}] vs ${itemVal} [${pB.sealFamily}])`,
      };
    }
  }

  // Generic normalized string comparison (thread, phase, output, profile, port_size, etc.)
  const strA = normalizeText(reqVal).toUpperCase().replace(/\s+/g, '');
  const strB = normalizeText(itemVal).toUpperCase().replace(/\s+/g, '');
  const matches = strA === strB;
  return {
    comparable: true,
    matches,
    reason: matches ? `Matches (${reqVal})` : `Conflict (${reqVal} vs ${itemVal})`,
  };
}
