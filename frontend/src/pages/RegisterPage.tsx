import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Play } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useIntro } from '../context/IntroContext';
import { formatApiError } from '../api/client';
import { TetherLogo } from '../components/brand/TetherLogo';
import { GENERATED_ASSETS } from '../constants/statuses';
import { EASE_OUT_EXPO, RevealImage } from '../components/motion/MotionPrimitives';

export function RegisterPage() {
  const prefersReduced = useReducedMotion();
  const { replayIntro } = useIntro();
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !email.trim() || password.length < 6) {
      setError('Please provide your full name, valid email, and a password of at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
        organizationId: organizationId.trim() || undefined,
      });
      navigate(organizationId.trim() ? '/' : '/onboarding/organization', { replace: true });
    } catch (err) {
      setError(formatApiError(err, 'Registration could not be completed.').message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F7F7F2]">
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
          <p className="text-xs font-medium text-[#2457E6]">Organization Onboarding</p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#172B3A]">
            Join the Tether industrial network
          </h1>
          <p className="mt-2.5 text-sm text-[#64748B] leading-relaxed">
            Create your account to register a manufacturing plant, supplier facility, or regional
            warehouse.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 p-3.5 rounded-lg bg-[#E76F51]/8 border border-[#E76F51]/30 flex items-start gap-2.5 text-sm text-[#172B3A]"
            >
              <AlertCircle className="w-4 h-4 text-[#E76F51] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="reg-name" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                Full Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Priya Sharma"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg text-[#172B3A] outline-none"
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                Work Email
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@facility.industrial"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg text-[#172B3A] outline-none"
              />
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg text-[#172B3A] outline-none"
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

            <div>
              <label htmlFor="reg-org" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                Existing Organization ID{' '}
                <span className="font-normal text-[#64748B]">(optional)</span>
              </label>
              <input
                id="reg-org"
                type="text"
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                placeholder="Leave blank to register a new facility next"
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg text-[#172B3A] placeholder:font-sans placeholder:text-[#94A3B8] outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating account…</span>
                </>
              ) : (
                <>
                  <span>Create Account</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-5 text-sm text-[#64748B]">
            Already registered?{' '}
            <Link to="/login" className="font-medium text-[#2457E6] hover:underline">
              Sign in instead
            </Link>
          </p>
        </motion.div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
          <span>Industries never stand alone.</span>
          <button
            type="button"
            onClick={replayIntro}
            className="inline-flex items-center gap-1 hover:text-[#2457E6] transition-colors cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>Replay Intro</span>
          </button>
        </div>
      </div>

      <div className="hidden lg:block lg:col-span-6 relative overflow-hidden bg-[#172B3A]">
        <RevealImage
          src={GENERATED_ASSETS.authCampus}
          alt="Connected industrial facilities and logistics bays"
          containerClassName="absolute inset-0 w-full h-full"
          className="w-full h-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(23,43,58,0.12) 0%, rgba(23,43,58,0.38) 55%, rgba(23,43,58,0.88) 100%)',
          }}
        />
        <motion.div
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.15, ease: EASE_OUT_EXPO }}
          className="relative z-10 h-full flex flex-col justify-end p-12 text-white"
        >
          <div className="max-w-lg">
            <p className="font-mono text-xs tracking-wide text-[#E8ECFC]">
              SAFE INVENTORY SHARING
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold leading-tight [text-wrap:balance]">
              Protect your safety stock while helping neighboring plants stay online.
            </h2>
            <p className="mt-3 text-sm text-white/80 leading-relaxed">
              Every lending agreement enforces minimum safety buffers, transparent risk checks, and
              replacement-backed replenishment tracking.
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
