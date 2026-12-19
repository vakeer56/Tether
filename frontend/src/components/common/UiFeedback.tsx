import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Building2, RefreshCw, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_OUT_EXPO } from '../motion/MotionPrimitives';

export function OrganizationSetupBanner() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
      className="bg-white border border-[#2457E6]/30 rounded-2xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4 shadow-xs"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[#E8ECFC] text-[#2457E6] flex items-center justify-center shrink-0">
          <Building2 className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-base font-bold text-[#172B3A]">
            Complete your organization setup
          </h2>
          <p className="mt-1 text-sm text-[#64748B] max-w-xl leading-relaxed">
            Register your factory, spare-part dealer, warehouse, or repair shop profile to unlock
            live dashboard metrics, inventory management, emergency requests, and supplier matching.
          </p>
        </div>
      </div>
      <Link
        to="/onboarding/organization"
        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg transition-colors whitespace-nowrap shrink-0"
      >
        <span>Register Organization</span>
        <ArrowRight className="w-4 h-4" />
      </Link>
    </motion.div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
      className="bg-white border border-[#E2E8F0] rounded-xl px-6 py-12 text-center"
    >
      {icon && (
        <div className="mx-auto mb-3.5 w-11 h-11 rounded-xl bg-[#F7F7F2] border border-[#E2E8F0] flex items-center justify-center text-[#64748B]">
          {icon}
        </div>
      )}
      <h3 className="font-display text-base font-semibold text-[#172B3A]">{title}</h3>
      <p className="mt-1.5 text-sm text-[#64748B] max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </motion.div>
  );
}

export function ErrorBanner({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
      className="bg-white border border-[#E76F51]/35 rounded-xl p-4 sm:p-5 flex flex-wrap items-start justify-between gap-4 shadow-xs"
    >
      <div className="flex items-start gap-3 min-w-0">
        <AlertCircle className="w-5 h-5 text-[#E76F51] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[#172B3A]">{title}</div>
          <p className="mt-0.5 text-sm text-[#64748B] leading-relaxed">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#172B3A] bg-[#F7F7F2] hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      )}
    </motion.div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'cobalt',
  busy = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: 'cobalt' | 'coral' | 'green';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const btnClass =
    tone === 'coral'
      ? 'bg-[#E76F51] hover:bg-[#D55E40] text-white'
      : tone === 'green'
      ? 'bg-[#168A68] hover:bg-[#127356] text-white'
      : 'bg-[#2457E6] hover:bg-[#1D47C2] text-white';

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => !busy && onCancel()}
            className="fixed inset-0 bg-[#172B3A]/42 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
            className="relative z-10 w-full max-w-md bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-[#172B3A]">{title}</h2>
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                aria-label="Close dialog"
                className="p-1 text-[#64748B] hover:text-[#172B3A] rounded-md hover:bg-[#F7F7F2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-2 text-sm text-[#64748B] leading-relaxed">{description}</p>
            {children && <div className="mt-4">{children}</div>}
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-[#64748B] hover:text-[#172B3A] bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy}
                className={`px-4 py-2 text-sm font-medium rounded-lg shadow-xs transition-colors disabled:opacity-55 cursor-pointer ${btnClass}`}
              >
                {busy ? 'Processing…' : confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
