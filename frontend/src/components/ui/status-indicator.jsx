import { cn } from '../../lib/utils.js';

const dotColors = {
  success: 'bg-emerald-600',
  warning: 'bg-amber-500',
  danger: 'bg-red-600',
  info: 'bg-sky-600',
  neutral: 'bg-slate-400',
};

const textColors = {
  success: 'text-emerald-800',
  warning: 'text-amber-800',
  danger: 'text-red-800',
  info: 'text-sky-800',
  neutral: 'text-slate-600',
};

export function StatusIndicator({ label, variant = 'neutral', className }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', textColors[variant], className)}>
      <span
        className={cn('h-2 w-2 rounded-full shrink-0', dotColors[variant])}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  );
}
