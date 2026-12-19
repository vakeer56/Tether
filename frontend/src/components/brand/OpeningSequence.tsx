import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { TetherLogo } from './TetherLogo';

interface OpeningSequenceProps {
  onComplete: () => void;
  reducedMotion: boolean;
}

const TOTAL_SEQUENCE_MS = 2650;
const FAILSAFE_MS = 3800;

interface HandoffTarget {
  x: number;
  y: number;
  scale: number;
}

/**
 * Full-reload signature opening experience for Tether.
 * 1. Draws a radiant cobalt-blue industrial connection network across Warm Porcelain.
 * 2. Smoothly assembles the Tether interconnected-node mark from converging network nodes.
 * 3. Reveals the `tether.` wordmark and tagline with crisp masked typography.
 * 4. Glides the assembled logo naturally into the live navigation bar position.
 * Never blocks or causes a blank screen (guarded by skip, keyboard, and failsafe timer).
 */
export function OpeningSequence({ onComplete, reducedMotion }: OpeningSequenceProps) {
  const completedRef = useRef(false);
  const logoAnchorRef = useRef<HTMLDivElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [stage, setStage] = useState<'network' | 'assemble' | 'wordmark' | 'handoff'>(
    reducedMotion ? 'wordmark' : 'network'
  );
  const [handoffTarget, setHandoffTarget] = useState<HandoffTarget>({
    x: -320,
    y: -260,
    scale: 0.42,
  });

  const computeNavTarget = useCallback((): HandoffTarget => {
    try {
      const navLogo = document.querySelector('[data-tether-nav-logo="true"]');
      const anchor = logoAnchorRef.current;
      if (navLogo && anchor) {
        const navRect = navLogo.getBoundingClientRect();
        const anchorRect = anchor.getBoundingClientRect();
        if (navRect.width > 0 && anchorRect.width > 0) {
          const dx = navRect.left + navRect.width / 2 - (anchorRect.left + anchorRect.width / 2);
          const dy = navRect.top + navRect.height / 2 - (anchorRect.top + anchorRect.height / 2);
          const scale = Math.max(0.32, Math.min(0.65, navRect.height / Math.max(anchorRect.height, 1)));
          return { x: dx, y: dy, scale };
        }
      }
    } catch {
      // Fallback gracefully
    }
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    return {
      x: -Math.min(vw * 0.36, 480),
      y: -(vh * 0.41),
      scale: 0.4,
    };
  }, []);

  const finish = useCallback(
    (immediate = false) => {
      if (completedRef.current) return;
      completedRef.current = true;
      if (immediate || reducedMotion) {
        setStage('handoff');
        window.setTimeout(() => onCompleteRef.current(), 180);
        return;
      }
      setHandoffTarget(computeNavTarget());
      setStage('handoff');
      window.setTimeout(() => {
        onCompleteRef.current();
      }, 480);
    },
    [computeNavTarget, reducedMotion]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish]);

  useEffect(() => {
    // Hard failsafe: guarantees the intro can NEVER remain stuck or block content
    const failsafe = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
      }
    }, FAILSAFE_MS);

    if (reducedMotion) {
      const quick = window.setTimeout(() => finish(true), 650);
      return () => {
        window.clearTimeout(failsafe);
        window.clearTimeout(quick);
      };
    }

    const tAssemble = window.setTimeout(() => setStage('assemble'), 420);
    const tWordmark = window.setTimeout(() => setStage('wordmark'), 1120);
    const tHandoff = window.setTimeout(() => finish(false), TOTAL_SEQUENCE_MS - 480);

    return () => {
      window.clearTimeout(failsafe);
      window.clearTimeout(tAssemble);
      window.clearTimeout(tWordmark);
      window.clearTimeout(tHandoff);
    };
  }, [finish, reducedMotion]);

  const isHandoff = stage === 'handoff';
  const showWordmark = stage === 'wordmark' || stage === 'handoff';

  const letters = ['t', 'e', 't', 'h', 'e', 'r', '.'];

  return (
    <motion.div
      role="dialog"
      aria-label="Tether introductory animation"
      initial={{ opacity: 1 }}
      animate={{ opacity: isHandoff ? 0 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.44, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden select-none px-6"
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #FFFFFF 0%, #F7F7F2 56%, #EEF1F8 100%)',
      }}
    >
      {/* Full-viewport subtle cobalt network filaments feeding into the central emblem */}
      {!reducedMotion && (
        <svg
          viewBox="0 0 1200 700"
          className="pointer-events-none absolute inset-0 w-full h-full"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          {/* Curved regional filaments converging toward center (600, 310) */}
          {[
            { d: 'M80 540 C240 460, 410 380, 562 308', delay: 0.04, color: '#2457E6' },
            { d: 'M140 160 C310 200, 440 250, 562 308', delay: 0.1, color: '#2457E6' },
            { d: 'M1120 520 C960 440, 790 375, 638 308', delay: 0.07, color: '#2457E6' },
            { d: 'M1060 155 C900 205, 760 255, 638 308', delay: 0.13, color: '#168A68' },
            { d: 'M600 660 C600 540, 600 440, 600 356', delay: 0.15, color: '#168A68' },
            { d: 'M600 40 C600 130, 600 210, 600 278', delay: 0.08, color: '#2457E6' },
          ].map((arc, idx) => (
            <g key={idx}>
              <motion.path
                d={arc.d}
                stroke={arc.color}
                strokeOpacity={showWordmark ? 0.1 : 0.24}
                strokeWidth="1.5"
                strokeLinecap="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{
                  pathLength: 1,
                  opacity: isHandoff ? 0 : showWordmark ? 0.45 : 0.9,
                }}
                transition={{ duration: 0.72, delay: arc.delay, ease: [0.22, 1, 0.36, 1] }}
              />
              {/* Travelling energy packet along each filament */}
              <motion.path
                d={arc.d}
                stroke={arc.color}
                strokeWidth="3"
                strokeLinecap="round"
                initial={{ pathLength: 0.06, pathOffset: 0, opacity: 0 }}
                animate={{
                  pathLength: [0.06, 0.18, 0.04],
                  pathOffset: [0, 0.88, 1],
                  opacity: [0, 0.95, 0],
                }}
                transition={{
                  duration: 0.88,
                  delay: arc.delay + 0.06,
                  ease: [0.22, 1, 0.36, 1],
                }}
              />
            </g>
          ))}

          {/* Origin perimeter facility nodes */}
          {[
            { cx: 80, cy: 540, delay: 0.02 },
            { cx: 140, cy: 160, delay: 0.08 },
            { cx: 1120, cy: 520, delay: 0.05 },
            { cx: 1060, cy: 155, delay: 0.11 },
            { cx: 600, cy: 660, delay: 0.13 },
            { cx: 600, cy: 40, delay: 0.06 },
          ].map((node, i) => (
            <motion.circle
              key={i}
              cx={node.cx}
              cy={node.cy}
              r="4.5"
              fill="#FFFFFF"
              stroke="#2457E6"
              strokeWidth="2"
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: isHandoff ? 0 : showWordmark ? 0.25 : 0.75 }}
              transition={{ duration: 0.32, delay: node.delay }}
            />
          ))}
        </svg>
      )}

      {/* Skip control — always immediately interactive */}
      <button
        type="button"
        onClick={() => finish(true)}
        className="absolute top-6 right-6 z-20 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#64748B] hover:text-[#172B3A] bg-white/90 hover:bg-white border border-[#E2E8F0] hover:border-[#2457E6]/45 rounded-lg shadow-xs transition-colors cursor-pointer"
      >
        <span>Skip intro</span>
        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      {/* Central brand assembly that glides smoothly into the navigation bar on handoff */}
      <div className="relative z-10 flex flex-col items-center">
        <motion.div
          ref={logoAnchorRef}
          animate={
            isHandoff
              ? {
                  x: handoffTarget.x,
                  y: handoffTarget.y,
                  scale: handoffTarget.scale,
                  opacity: 0.15,
                }
              : { x: 0, y: 0, scale: 1, opacity: 1 }
          }
          transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col items-center"
        >
          {!reducedMotion ? (
            <div className="relative w-36 h-32 flex items-center justify-center">
              <svg viewBox="0 0 140 128" className="w-full h-full" fill="none" aria-hidden="true">
                {/* Soft cobalt aura ring expanding once assembled */}
                <motion.circle
                  cx="70"
                  cy="62"
                  r="42"
                  stroke="#2457E6"
                  strokeWidth="1.2"
                  strokeDasharray="4 5"
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={
                    stage === 'assemble' || showWordmark
                      ? { scale: 1, opacity: 0.22, rotate: 18 }
                      : { scale: 0.7, opacity: 0 }
                  }
                  transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Tether emblem connecting paths */}
                <motion.path
                  d="M36 44 C56 26, 84 26, 104 44"
                  stroke="#2457E6"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={
                    stage !== 'network'
                      ? { pathLength: 1, opacity: 1 }
                      : { pathLength: 0, opacity: 0 }
                  }
                  transition={{ duration: 0.52, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d="M36 44 C32 72, 46 94, 70 104"
                  stroke="#172B3A"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={
                    stage !== 'network'
                      ? { pathLength: 1, opacity: 0.88 }
                      : { pathLength: 0, opacity: 0 }
                  }
                  transition={{ duration: 0.54, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d="M104 44 C108 72, 94 94, 70 104"
                  stroke="#2457E6"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={
                    stage !== 'network'
                      ? { pathLength: 1, opacity: 1 }
                      : { pathLength: 0, opacity: 0 }
                  }
                  transition={{ duration: 0.54, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d="M36 44 L70 66 L104 44 M70 66 L70 104"
                  stroke="#2457E6"
                  strokeOpacity="0.38"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={stage !== 'network' ? { pathLength: 1 } : { pathLength: 0 }}
                  transition={{ duration: 0.48, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
                />

                {/* Three outer nodes flying inward from separated origins into assembled Tether mark */}
                <motion.circle
                  cx="36"
                  cy="44"
                  r="8"
                  fill="#FFFFFF"
                  stroke="#172B3A"
                  strokeWidth="3.8"
                  initial={{ x: -34, y: -18, scale: 0.35, opacity: 0 }}
                  animate={
                    stage === 'network'
                      ? { x: -18, y: -8, scale: 0.85, opacity: 0.9 }
                      : { x: 0, y: 0, scale: 1, opacity: 1 }
                  }
                  transition={{ duration: 0.58, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.circle
                  cx="104"
                  cy="44"
                  r="8"
                  fill="#FFFFFF"
                  stroke="#2457E6"
                  strokeWidth="3.8"
                  initial={{ x: 34, y: -18, scale: 0.35, opacity: 0 }}
                  animate={
                    stage === 'network'
                      ? { x: 18, y: -8, scale: 0.85, opacity: 0.9 }
                      : { x: 0, y: 0, scale: 1, opacity: 1 }
                  }
                  transition={{ duration: 0.58, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.circle
                  cx="70"
                  cy="104"
                  r="8"
                  fill="#FFFFFF"
                  stroke="#168A68"
                  strokeWidth="3.8"
                  initial={{ x: 0, y: 32, scale: 0.35, opacity: 0 }}
                  animate={
                    stage === 'network'
                      ? { x: 0, y: 16, scale: 0.85, opacity: 0.9 }
                      : { x: 0, y: 0, scale: 1, opacity: 1 }
                  }
                  transition={{ duration: 0.58, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                />
                {/* Central nexus node */}
                <motion.circle
                  cx="70"
                  cy="66"
                  r="5.6"
                  fill="#2457E6"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={
                    stage !== 'network'
                      ? { scale: [0, 1.25, 1], opacity: 1 }
                      : { scale: 0, opacity: 0 }
                  }
                  transition={{ duration: 0.44, delay: 0.34, ease: [0.22, 1, 0.36, 1] }}
                />
              </svg>
            </div>
          ) : (
            <div className="mb-3">
              <TetherLogo size="lg" showWordmark={false} />
            </div>
          )}
        </motion.div>

        {/* Typographic reveal of `tether.` wordmark & tagline */}
        <motion.div
          animate={{ opacity: isHandoff ? 0 : 1, y: isHandoff ? -12 : 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="mt-1 text-center"
        >
          <div className="overflow-hidden inline-flex items-baseline font-display text-4xl sm:text-[3rem] font-bold tracking-[-0.04em] text-[#172B3A]">
            {letters.map((char, idx) => (
              <motion.span
                key={idx}
                initial={reducedMotion ? false : { y: 36, opacity: 0 }}
                animate={showWordmark ? { y: 0, opacity: 1 } : { y: 36, opacity: 0 }}
                transition={{
                  duration: 0.42,
                  delay: reducedMotion ? 0 : idx * 0.036,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={char === '.' ? 'text-[#2457E6]' : ''}
              >
                {char}
              </motion.span>
            ))}
          </div>

          <motion.p
            initial={reducedMotion ? false : { opacity: 0, y: 10, letterSpacing: '0.06em' }}
            animate={
              showWordmark
                ? { opacity: 1, y: 0, letterSpacing: '0.01em' }
                : { opacity: 0, y: 10, letterSpacing: '0.06em' }
            }
            transition={{ duration: 0.48, delay: reducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="mt-2.5 text-sm sm:text-base font-medium text-[#64748B]"
          >
            Industries never stand alone.
          </motion.p>
        </motion.div>
      </div>
    </motion.div>
  );
}
