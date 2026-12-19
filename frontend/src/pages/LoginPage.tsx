import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Play } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useIntro } from '../context/IntroContext';
import { formatApiError, type DemoPersonaKey } from '../api/client';
import { TetherLogo } from '../components/brand/TetherLogo';
import { GENERATED_ASSETS } from '../constants/statuses';
import { EASE_OUT_EXPO, RevealImage } from '../components/motion/MotionPrimitives';

export function LoginPage() {
  const prefersReduced = useReducedMotion();
  const { replayIntro } = useIntro();
  const { login, enterDemoMode, sessionMessage, clearSessionMessage } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as any)?.from?.pathname || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearSessionMessage();
    setError(null);

    if (!email.trim() || !password) {
      setError('Enter both your work email and password to continue.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const normalized = formatApiError(err, 'Invalid email or password.');
      setError(normalized.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLaunch = (persona: DemoPersonaKey) => {
    enterDemoMode(persona);
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F7F7F2]">
      {/* Left Editorial Form Pane */}
      <div className="lg:col-span-6 flex flex-col justify-between px-6 sm:px-12 lg:px-16 py-10 bg-white border-r border-[#E2E8F0]">
        <div data-tether-nav-logo="true" className="inline-block">
          <TetherLogo size="md" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md mx-auto my-10"
        >
          <p className="text-xs font-medium text-[#2457E6]">Industrial Recovery Network</p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#172B3A] [text-wrap:balance]">
            Sign in to your facility workspace
          </h1>
          <p className="mt-2.5 text-sm text-[#64748B] leading-relaxed">
            Coordinate emergency spare-part discovery, verified stock holds, and replacement-backed
            lending across partner facilities.
          </p>

          {(sessionMessage || error) && (
            <div
              role="alert"
              className="mt-6 p-3.5 rounded-lg bg-[#E76F51]/8 border border-[#E76F51]/30 flex items-start gap-2.5 text-sm text-[#172B3A]"
            >
              <AlertCircle className="w-4 h-4 text-[#E76F51] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error || sessionMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                Work Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="engineer@plant.industrial"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg text-[#172B3A] placeholder:text-[#94A3B8] outline-none transition-colors"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg text-[#172B3A] placeholder:text-[#94A3B8] outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#172B3A] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in…</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-5 text-sm text-[#64748B]">
            New to Tether?{' '}
            <Link to="/register" className="font-medium text-[#2457E6] hover:underline">
              Create an organization account
            </Link>
          </p>

          {/* Explicitly Separated Demonstration Preview Launcher */}
          <div className="mt-8 pt-6 border-t border-[#E2E8F0]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#172B3A]">
                Preview without live backend
              </span>
              <span className="font-mono text-[11px] text-[#64748B]">Demonstration Mode</span>
            </div>
            <p className="mt-1 text-xs text-[#64748B] leading-relaxed">
              Explore all workflows with Hingna MIDC sample fixtures without connecting to MongoDB
              or altering production data.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'factory', label: 'Factory View' },
                  { id: 'supplier', label: 'Supplier View' },
                  { id: 'admin', label: 'Admin View' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleDemoLaunch(p.id)}
                  className="px-3 py-2 text-xs font-medium text-[#172B3A] bg-[#F7F7F2] hover:bg-[#E8ECFC] hover:text-[#2457E6] border border-[#E2E8F0] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </motion.div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
          <span>Industries never stand alone.</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={replayIntro}
              className="inline-flex items-center gap-1 hover:text-[#2457E6] transition-colors cursor-pointer"
            >
              <Play className="w-3 h-3" />
              <span>Replay Intro</span>
            </button>
            <Link to="/system-status" className="hover:text-[#172B3A] underline-offset-2 hover:underline">
              System Status
            </Link>
          </div>
        </div>
      </div>

      {/* Right Architectural Industrial Campus Photography + Subtle Animated Network Paths */}
      <div className="hidden lg:block lg:col-span-6 relative overflow-hidden bg-[#172B3A]">
        <RevealImage
          src={GENERATED_ASSETS.authCampus}
          alt="Modern industrial manufacturing campus and logistics bays in daylight"
          containerClassName="absolute inset-0 w-full h-full"
          className="w-full h-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(23,43,58,0.12) 0%, rgba(23,43,58,0.35) 55%, rgba(23,43,58,0.88) 100%)',
          }}
        />

        {/* Subtle animated collaborative connection arcs over the architectural campus */}
        <svg
          viewBox="0 0 600 760"
          className="pointer-events-none absolute inset-0 w-full h-full"
          fill="none"
          aria-hidden="true"
        >
          <motion.path
            d="M110 470 C220 380, 350 390, 480 430"
            stroke="#FFFFFF"
            strokeOpacity="0.62"
            strokeWidth="1.8"
            strokeDasharray="6 6"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.5, ease: EASE_OUT_EXPO }}
          />
          <motion.path
            d="M210 530 C300 450, 390 455, 480 430"
            stroke="#E8ECFC"
            strokeOpacity="0.58"
            strokeWidth="1.5"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.8, delay: 0.25, ease: EASE_OUT_EXPO }}
          />
          {!prefersReduced && (
            <>
              <motion.circle
                cx="110"
                cy="470"
                r="5"
                stroke="#FFFFFF"
                strokeWidth="1.5"
                animate={{ r: [5, 16], opacity: [0.65, 0] }}
                transition={{ duration: 2.6, repeat: Infinity, ease: 'easeOut' }}
              />
              <motion.circle
                cx="480"
                cy="430"
                r="5"
                stroke="#36C98F"
                strokeWidth="1.5"
                animate={{ r: [5, 16], opacity: [0.65, 0] }}
                transition={{ duration: 2.6, delay: 1.1, repeat: Infinity, ease: 'easeOut' }}
              />
            </>
          )}
          <circle cx="110" cy="470" r="5" fill="#2457E6" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="480" cy="430" r="5" fill="#168A68" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="210" cy="530" r="4" fill="#FFFFFF" />
        </svg>

        <motion.div
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.15, ease: EASE_OUT_EXPO }}
          className="relative z-10 h-full flex flex-col justify-end p-12 text-white"
        >
          <div className="max-w-lg">
            <p className="font-mono text-xs tracking-wide text-[#E8ECFC]">
              MUTUAL-AID RECOVERY NETWORK
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold leading-tight [text-wrap:balance]">
              Turn hours of unplanned downtime into minutes of coordinated recovery.
            </h2>
            <p className="mt-3 text-sm text-white/80 leading-relaxed">
              Verified factories, regional warehouses, and industrial suppliers share critical
              spares safely through structured reservations and replacement-backed lending.
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
