import { cn } from '../../lib/utils.js';

export function Input({ className, type = 'text', error, ...props }) {
  return (
    <input
      type={type}
      aria-invalid={error ? 'true' : undefined}
      className={cn(
        'flex h-9 w-full rounded-md border bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-60',
        error
          ? 'border-red-500 focus-visible:outline-red-600'
          : 'border-slate-300 hover:border-slate-400',
        className
      )}
      {...props}
    />
  );
}
