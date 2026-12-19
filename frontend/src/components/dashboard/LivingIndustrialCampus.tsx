import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

type CyclePhase =
  | 'interrupted'
  | 'signaling'
  | 'matched'
  | 'dispatching'
  | 'restored';

const PHASE_TIMINGS: Array<{
  phase: CyclePhase;
  durationMs: number;
  caption: string;
}> = [
  { phase: 'interrupted', durationMs: 1850, caption: '01 · Plant A reports spindle failure' },
  { phase: 'signaling', durationMs: 1750, caption: '02 · Network broadcasts regional spares query' },
  { phase: 'matched', durationMs: 1650, caption: '03 · Partner depot confirms verified stock' },
  { phase: 'dispatching', durationMs: 2800, caption: '04 · Emergency spare in road transit' },
  { phase: 'restored', durationMs: 2650, caption: '05 · Component installed · Line restored' },
];

/**
 * Signature Illustrative Architectural Industrial Campus.
 * Depicts Tether's collaborative recovery loop across realistic daylight industrial architecture:
 * sawtooth manufacturing roofs, HVAC/vent stacks, loading bays, road traffic, signal arcs,
 * emergency dispatch van, and smooth coral -> recovery green restoration.
 * Pauses offscreen and respects prefers-reduced-motion.
 */
export function LivingIndustrialCampus() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const [phaseIdx, setPhaseIdx] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => setInView(Boolean(entries[0]?.isIntersecting)),
      { threshold: 0.08 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (reducedMotion || !inView) return;
    const current = PHASE_TIMINGS[phaseIdx];
    const timer = window.setTimeout(() => {
      setPhaseIdx((prev) => (prev + 1) % PHASE_TIMINGS.length);
    }, current.durationMs);
    return () => window.clearTimeout(timer);
  }, [phaseIdx, inView, reducedMotion]);

  const currentPhase: CyclePhase = reducedMotion ? 'restored' : PHASE_TIMINGS[phaseIdx].phase;
  const currentCaption = reducedMotion
    ? 'Connected industrial recovery network'
    : PHASE_TIMINGS[phaseIdx].caption;

  const isCoral = currentPhase === 'interrupted' || currentPhase === 'signaling';
  const isSignaling = currentPhase === 'signaling';
  const isMatched = currentPhase === 'matched';
  const isSupplierActive = currentPhase === 'matched' || currentPhase === 'dispatching';
  const isDispatching = currentPhase === 'dispatching';
  const isRestored = currentPhase === 'restored';

  const plantAccent = isCoral ? '#E76F51' : isRestored ? '#168A68' : '#2457E6';

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[268px] sm:h-[296px] lg:h-full lg:min-h-[296px] rounded-2xl bg-[#F3F4EE] border border-[#E2E8F0] overflow-hidden flex flex-col justify-between shadow-xs"
      aria-label="Illustrative architectural animation of industrial facilities collaborating to restore production"
    >
      {/* Top status narrative strip with smooth crossfade */}
      <div className="relative z-10 px-5 pt-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0 h-5 flex items-center overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.span
              key={currentCaption}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="font-mono text-[11px] font-medium text-[#172B3A] truncate"
            >
              {currentCaption}
            </motion.span>
          </AnimatePresence>
        </div>
        <span className="text-[11px] text-[#64748B] whitespace-nowrap shrink-0">
          Illustrative animation · Not live telemetry
        </span>
      </div>

      {/* Detailed Isometric Daylight Industrial Campus */}
      <div className="relative flex-1 w-full">
        <svg
          viewBox="0 0 700 296"
          className="w-full h-full"
          fill="none"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            {/* Concrete campus ground + subtle architectural tile texture */}
            <linearGradient id="campus-terrace" x1="0" y1="0" x2="0.2" y2="1">
              <stop offset="0%" stopColor="#F8F8F4" />
              <stop offset="55%" stopColor="#EFF1EA" />
              <stop offset="100%" stopColor="#E6E9E0" />
            </linearGradient>

            <pattern
              id="concrete-grid"
              width="28"
              height="16"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M0 8 L14 0 L28 8 L14 16 Z"
                fill="none"
                stroke="#CBD5E1"
                strokeOpacity="0.28"
                strokeWidth="0.6"
              />
            </pattern>

            <linearGradient id="roof-bright" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E4EAF1" />
            </linearGradient>
            <linearGradient id="roof-sawtooth" x1="0" y1="0" x2="1" y2="0.8">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="100%" stopColor="#DCE4EE" />
            </linearGradient>
            <linearGradient id="wall-shade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D8E0E9" />
              <stop offset="100%" stopColor="#C1CDD9" />
            </linearGradient>
            <linearGradient id="wall-sun" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F5F7FA" />
              <stop offset="100%" stopColor="#E0E7F0" />
            </linearGradient>
            <linearGradient id="skylight-glass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#BFD3F8" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#2457E6" stopOpacity="0.24" />
            </linearGradient>
            <linearGradient id="road-asphalt" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#DDE3EB" />
              <stop offset="100%" stopColor="#CED6E0" />
            </linearGradient>
            <filter id="building-shadow" x="-18%" y="-18%" width="140%" height="145%">
              <feDropShadow
                dx="2"
                dy="7"
                stdDeviation="5.5"
                floodColor="#172B3A"
                floodOpacity="0.11"
              />
            </filter>
            <filter id="signal-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Ground terrace slab with soft bottom thickness & subtle texture */}
          <polygon
            points="350,24 676,154 350,282 24,154"
            fill="#DCE2E8"
            transform="translate(0, 5)"
          />
          <polygon
            points="350,24 676,154 350,282 24,154"
            fill="url(#campus-terrace)"
            stroke="#D6DDE6"
            strokeWidth="1.2"
          />
          <polygon
            points="350,24 676,154 350,282 24,154"
            fill="url(#concrete-grid)"
          />

          {/* Perimeter service road & arterial industrial corridor */}
          <path
            d="M492 132 L372 183 L258 135 L182 169"
            stroke="#BDC8D6"
            strokeWidth="25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M492 132 L372 183 L258 135 L182 169"
            stroke="url(#road-asphalt)"
            strokeWidth="21"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Lane center dashes */}
          <path
            d="M492 132 L372 183 L258 135 L182 169"
            stroke="#FFFFFF"
            strokeOpacity="0.85"
            strokeWidth="1.35"
            strokeDasharray="6 6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Secondary road branch to Regional Warehouse & lower perimeter lane */}
          <path
            d="M258 135 L312 112"
            stroke="#CBD4DF"
            strokeWidth="14"
            strokeLinecap="round"
          />
          <path
            d="M258 135 L312 112"
            stroke="#E1E6EE"
            strokeWidth="11"
            strokeLinecap="round"
          />
          <path
            d="M372 183 L452 216 L546 176"
            stroke="#CBD4DF"
            strokeWidth="14"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M372 183 L452 216 L546 176"
            stroke="#E1E6EE"
            strokeWidth="11"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Subtle ambient service shuttle circulating smoothly on the lower logistics lane */}
          {!reducedMotion && inView && (
            <motion.g
              animate={{
                x: [534, 452, 384, 452, 534],
                y: [181, 215, 187, 215, 181],
                opacity: [0.85, 0.95, 0.85, 0.95, 0.85],
              }}
              transition={{
                duration: 12,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
            >
              <ellipse cx="0" cy="4" rx="8.5" ry="3.8" fill="#172B3A" fillOpacity="0.16" />
              <rect
                x="-7"
                y="-4.5"
                width="14"
                height="7.5"
                rx="2"
                fill="#FFFFFF"
                stroke="#64748B"
                strokeWidth="1.1"
              />
              <rect x="-4" y="-2.8" width="5" height="3" rx="0.8" fill="#94A3B8" />
            </motion.g>
          )}

          {/* Architectural Landscaped Greenery with Grounded Soft Shadows */}
          {[
            { cx: 102, cy: 138, r: 9 },
            { cx: 118, cy: 130, r: 7 },
            { cx: 292, cy: 96, r: 7.5 },
            { cx: 598, cy: 150, r: 8.5 },
            { cx: 582, cy: 160, r: 6.5 },
            { cx: 312, cy: 232, r: 8 },
            { cx: 328, cy: 226, r: 6 },
          ].map((tree, idx) => (
            <g key={idx}>
              <ellipse
                cx={tree.cx + 4}
                cy={tree.cy + 4.5}
                rx={tree.r * 1.05}
                ry={tree.r * 0.55}
                fill="#172B3A"
                fillOpacity="0.09"
              />
              <circle
                cx={tree.cx}
                cy={tree.cy}
                r={tree.r}
                fill="#9BC4B2"
                stroke="#76A591"
                strokeWidth="0.9"
              />
              <circle cx={tree.cx - 2} cy={tree.cy - 2} r={tree.r * 0.42} fill="#B7D7C8" />
            </g>
          ))}

          {/* FACILITY 3 (Top Center): Regional Warehouse Hub */}
          <g filter="url(#building-shadow)">
            {/* Apron pad & painted bay lines */}
            <polygon points="360,36 446,72 384,99 298,63" fill="#DDE4EC" />
            {/* Walls */}
            <polygon
              points="306,62 382,94 382,120 306,88"
              fill="url(#wall-shade)"
              stroke="#B2C0CF"
              strokeWidth="0.8"
            />
            <polygon
              points="382,94 438,70 438,96 382,120"
              fill="url(#wall-sun)"
              stroke="#C9D3DF"
              strokeWidth="0.8"
            />
            {/* Roof deck */}
            <polygon
              points="362,38 438,70 382,94 306,62"
              fill="url(#roof-bright)"
              stroke="#CBD5E1"
              strokeWidth="0.9"
            />
            {/* Skylight strips */}
            <polygon points="334,63 376,81 384,77 342,59" fill="url(#skylight-glass)" />
            <polygon points="352,55 394,73 402,69 360,51" fill="url(#skylight-glass)" />
            {/* Industrial rooftop HVAC & cylindrical vents */}
            <polygon points="384,56 396,61 389,64 377,59" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="0.7" />
            <circle cx="330" cy="56" r="2.8" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="0.8" />
            <circle cx="338" cy="53" r="2.8" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="0.8" />
            {/* Warehouse entrance & twin roll-up loading bays */}
            <polygon points="392,98 403,93 403,109 392,114" fill="#334155" />
            <polygon points="409,91 420,86 420,102 409,107" fill="#334155" />
            {/* Loading dock canopy overhang */}
            <polygon points="388,96 424,81 428,83 392,98" fill="#94A3B8" />
            {/* Hub status node */}
            <circle
              cx="372"
              cy="66"
              r="4.2"
              fill={isSignaling ? '#2457E6' : '#64748B'}
              stroke="#FFFFFF"
              strokeWidth="1.6"
            />
          </g>

          {/* FACILITY 2 (Right): Partner Supplier & Spares Depot */}
          <g filter="url(#building-shadow)">
            {/* Concrete logistics apron with bay guide stripes */}
            <polygon points="532,78 624,117 536,155 444,116" fill="#DCE3EC" />
            <line x1="466" y1="126" x2="480" y2="120" stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.8" />
            <line x1="484" y1="134" x2="498" y2="128" stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.8" />
            {/* Building walls */}
            <polygon
              points="460,104 536,136 536,172 460,140"
              fill="url(#wall-shade)"
              stroke="#B2C0CF"
              strokeWidth="0.9"
            />
            <polygon
              points="536,136 604,107 604,143 536,172"
              fill="url(#wall-sun)"
              stroke="#C9D3DF"
              strokeWidth="0.9"
            />
            {/* Roof deck with parapet trim */}
            <polygon
              points="528,75 604,107 536,136 460,104"
              fill="url(#roof-bright)"
              stroke="#CBD5E1"
              strokeWidth="1"
            />
            {/* Solar array & HVAC plant on roof */}
            <polygon
              points="528,87 568,104 548,113 508,96"
              fill="url(#skylight-glass)"
              stroke="#2457E6"
              strokeOpacity="0.38"
              strokeWidth="0.8"
            />
            <polygon points="484,100 500,107 492,111 476,104" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="0.8" />
            {/* Loading bay shutters facing road + overhead canopy */}
            <polygon points="470,130 483,135.5 483,149 470,143.5" fill="#1E293B" />
            <polygon points="489,138 502,143.5 502,157 489,151.5" fill="#1E293B" />
            <polygon points="508,146 521,151.5 521,165 508,159.5" fill="#334155" />
            <polygon points="467,127 524,151 521,154 464,130" fill="#94A3B8" />
            {/* Office entrance glazing on right side */}
            <polygon
              points="550,140 588,124 588,139 550,155"
              fill="#2457E6"
              fillOpacity={isSupplierActive ? 0.28 : 0.14}
              stroke="#2457E6"
              strokeOpacity="0.35"
              strokeWidth="0.8"
            />

            {/* Supplier confirmation beacon + subtle response ripple */}
            <motion.circle
              cx="536"
              cy="104"
              r="5.8"
              animate={{
                fill: isSupplierActive ? '#2457E6' : isRestored ? '#168A68' : '#64748B',
              }}
              transition={{ duration: 0.45 }}
              stroke="#FFFFFF"
              strokeWidth="2"
            />
            {isMatched && !reducedMotion && (
              <motion.circle
                cx="536"
                cy="104"
                stroke="#2457E6"
                strokeWidth="2"
                initial={{ r: 6, opacity: 0.9 }}
                animate={{ r: 22, opacity: 0 }}
                transition={{ duration: 1.25, repeat: Infinity, ease: 'easeOut' }}
              />
            )}
          </g>

          {/* FACILITY 1 (Left Foreground): Precision Manufacturing Plant A */}
          <g filter="url(#building-shadow)">
            {/* Concrete yard apron */}
            <polygon points="158,134 264,179 172,220 66,175" fill="#DCE3EC" />
            {/* Main production hall walls */}
            <polygon
              points="84,162 172,199 172,238 84,201"
              fill="url(#wall-shade)"
              stroke="#B2C0CF"
              strokeWidth="0.9"
            />
            <polygon
              points="172,199 242,169 242,208 172,238"
              fill="url(#wall-sun)"
              stroke="#C9D3DF"
              strokeWidth="0.9"
            />
            {/* Main flat roof base */}
            <polygon
              points="154,132 242,169 172,199 84,162"
              fill="url(#roof-bright)"
              stroke="#CBD5E1"
              strokeWidth="1"
            />
            {/* Three realistic sawtooth industrial roof ridges with north-light glazing */}
            <g>
              <polygon
                points="102,158 148,138 164,145 118,165"
                fill="url(#roof-sawtooth)"
                stroke="#CBD5E1"
                strokeWidth="0.8"
              />
              <line x1="118" y1="165" x2="164" y2="145" stroke="#2457E6" strokeOpacity="0.3" strokeWidth="1.6" />

              <polygon
                points="128,169 174,149 190,156 144,176"
                fill="url(#roof-sawtooth)"
                stroke="#CBD5E1"
                strokeWidth="0.8"
              />
              <line x1="144" y1="176" x2="190" y2="156" stroke="#2457E6" strokeOpacity="0.3" strokeWidth="1.6" />

              <polygon
                points="154,180 200,160 216,167 170,187"
                fill="url(#roof-sawtooth)"
                stroke="#CBD5E1"
                strokeWidth="0.8"
              />
              <line x1="170" y1="187" x2="216" y2="167" stroke="#2457E6" strokeOpacity="0.3" strokeWidth="1.6" />
            </g>

            {/* Twin industrial rooftop exhaust vents */}
            <g>
              <rect x="97" y="150" width="6" height="8" rx="1.5" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="0.7" />
              <ellipse cx="100" cy="150" rx="3" ry="1.4" fill="#94A3B8" />
              <rect x="108" y="145" width="6" height="8" rx="1.5" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="0.7" />
              <ellipse cx="111" cy="145" rx="3" ry="1.4" fill="#94A3B8" />
            </g>

            {/* Architectural glass curtain wall that smoothly shifts tint coral -> cobalt -> recovery green */}
            <motion.polygon
              points="182,202 214,188 214,209 182,223"
              animate={{
                fill: plantAccent,
                fillOpacity: isCoral ? 0.24 : isRestored ? 0.26 : 0.2,
                stroke: plantAccent,
              }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              strokeOpacity="0.5"
              strokeWidth="0.9"
            />
            {/* Plant A receiving bay door & dock overhang */}
            <polygon points="220,182 234,176 234,193 220,199" fill="#1E293B" />
            <polygon points="217,181 236,173 239,175 220,183" fill="#94A3B8" />
            {/* Side clerestory factory windows */}
            <polygon points="96,178 156,204 156,210 96,184" fill="#94A3B8" fillOpacity="0.38" />

            {/* Smoothly transitioning Plant A status beacon */}
            <motion.circle
              cx="158"
              cy="163"
              r="6.5"
              animate={{ fill: plantAccent }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              stroke="#FFFFFF"
              strokeWidth="2.2"
            />

            {/* Subtle dual-ring emergency pulse during failure / signaling */}
            {isCoral && !reducedMotion && (
              <>
                <motion.circle
                  cx="158"
                  cy="163"
                  stroke="#E76F51"
                  strokeWidth="2"
                  initial={{ r: 7, opacity: 0.85 }}
                  animate={{ r: 24, opacity: 0 }}
                  transition={{ duration: 1.45, repeat: Infinity, ease: 'easeOut' }}
                />
                <motion.circle
                  cx="158"
                  cy="163"
                  stroke="#E76F51"
                  strokeWidth="1.4"
                  initial={{ r: 7, opacity: 0.65 }}
                  animate={{ r: 32, opacity: 0 }}
                  transition={{ duration: 1.45, delay: 0.45, repeat: Infinity, ease: 'easeOut' }}
                />
              </>
            )}

            {/* Calm restoration ring when Plant A transitions to recovery green */}
            {isRestored && !reducedMotion && (
              <motion.circle
                cx="158"
                cy="163"
                stroke="#168A68"
                strokeWidth="2.2"
                initial={{ r: 7, opacity: 0.9 }}
                animate={{ r: 26, opacity: 0 }}
                transition={{ duration: 1.5, ease: 'easeOut' }}
              />
            )}
          </g>

          {/* Elevated Cobalt-Blue Network Connection Arcs */}
          <path
            d="M158 156 C248 70, 424 50, 536 98"
            stroke="#2457E6"
            strokeOpacity={isSignaling || isSupplierActive ? 0.48 : 0.16}
            strokeWidth="1.8"
            strokeDasharray="5 5"
          />
          <path
            d="M158 156 C214 98, 294 74, 372 64"
            stroke="#2457E6"
            strokeOpacity={isSignaling ? 0.42 : 0.14}
            strokeWidth="1.4"
            strokeDasharray="4 4"
          />
          <path
            d="M372 64 C432 66, 488 76, 536 98"
            stroke="#2457E6"
            strokeOpacity={isSignaling || isMatched ? 0.35 : 0.12}
            strokeWidth="1.4"
            strokeDasharray="4 4"
          />

          {/* Outgoing query signals visibly travelling from Plant A -> Hub & Partner Supplier */}
          {isSignaling && !reducedMotion && (
            <g filter="url(#signal-glow)">
              <motion.path
                d="M158 156 C248 70, 424 50, 536 98"
                stroke="#2457E6"
                strokeWidth="3.2"
                strokeLinecap="round"
                initial={{ pathLength: 0.08, pathOffset: 0, opacity: 0 }}
                animate={{ pathLength: 0.24, pathOffset: 0.85, opacity: [0, 1, 1, 0] }}
                transition={{ duration: 1.3, ease: [0.22, 1, 0.36, 1] }}
              />
              <motion.path
                d="M158 156 C214 98, 294 74, 372 64"
                stroke="#2457E6"
                strokeWidth="2.6"
                strokeLinecap="round"
                initial={{ pathLength: 0.08, pathOffset: 0, opacity: 0 }}
                animate={{ pathLength: 0.26, pathOffset: 0.82, opacity: [0, 1, 1, 0] }}
                transition={{ duration: 1.05, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
              />
            </g>
          )}

          {/* Return confirmation pulse travelling from Partner Supplier -> Plant A */}
          {isMatched && !reducedMotion && (
            <g filter="url(#signal-glow)">
              <motion.path
                d="M536 98 C424 50, 248 70, 158 156"
                stroke="#168A68"
                strokeWidth="3.2"
                strokeLinecap="round"
                initial={{ pathLength: 0.08, pathOffset: 0, opacity: 0 }}
                animate={{ pathLength: 0.26, pathOffset: 0.84, opacity: [0, 1, 1, 0] }}
                transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
              />
            </g>
          )}

          {/* Animated Emergency Recovery Van gliding smoothly from Supplier Bay -> Plant A Receiving Bay */}
          {isDispatching && !reducedMotion && (
            <motion.g
              initial={{ x: 486, y: 135, opacity: 0 }}
              animate={{
                x: [486, 372, 258, 224],
                y: [135, 183, 135, 154],
                opacity: [0, 1, 1, 1],
              }}
              transition={{ duration: 2.55, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* Soft ground shadow */}
              <ellipse cx="0" cy="5.5" rx="13" ry="5.5" fill="#172B3A" fillOpacity="0.22" />
              {/* Isometric courier van body */}
              <rect
                x="-10"
                y="-6.5"
                width="20"
                height="11"
                rx="2.8"
                fill="#FFFFFF"
                stroke="#2457E6"
                strokeWidth="1.7"
              />
              {/* Cobalt stripe + windshield */}
              <rect x="-7" y="-3.5" width="8" height="5" rx="1" fill="#2457E6" />
              <rect x="3" y="-3" width="4.5" height="4" rx="0.8" fill="#E8ECFC" />
              {/* Subtle roof beacon */}
              <circle cx="0" cy="-6.5" r="2" fill="#2457E6" />
            </motion.g>
          )}

          {/* Crisp Architectural Facility Badges */}
          <g fontFamily="Inter, sans-serif" fontSize="10.5" fontWeight="600">
            <g transform="translate(80, 248)">
              <rect width="142" height="23" rx="6" fill="#FFFFFF" stroke="#E2E8F0" />
              <motion.circle
                cx="12"
                cy="11.5"
                r="3.6"
                animate={{ fill: plantAccent }}
                transition={{ duration: 0.55 }}
              />
              <text x="22" y="15" fill="#172B3A">
                {isCoral ? 'Plant A · Downtime' : isRestored ? 'Plant A · Restored' : 'Plant A · Recovery'}
              </text>
            </g>

            <g transform="translate(480, 178)">
              <rect width="144" height="23" rx="6" fill="#FFFFFF" stroke="#E2E8F0" />
              <motion.circle
                cx="12"
                cy="11.5"
                r="3.6"
                animate={{ fill: isSupplierActive ? '#2457E6' : '#168A68' }}
                transition={{ duration: 0.45 }}
              />
              <text x="22" y="15" fill="#172B3A">
                Partner Supplier Hub
              </text>
            </g>
          </g>
        </svg>
      </div>

      {/* Subtle phase progression indicator */}
      <div className="px-5 pb-3 flex items-center justify-between text-[11px] text-[#64748B]">
        <span>Hingna MIDC Campus Concept</span>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {PHASE_TIMINGS.map((p, idx) => (
            <span
              key={p.phase}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === phaseIdx
                  ? p.phase === 'restored'
                    ? 'w-5 bg-[#168A68]'
                    : p.phase === 'interrupted'
                    ? 'w-5 bg-[#E76F51]'
                    : 'w-5 bg-[#2457E6]'
                  : 'w-1.5 bg-[#CBD5E1]'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
