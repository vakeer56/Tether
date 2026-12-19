import { cn } from '../../lib/utils.js';

export function Label({ className, required, children, ...props }) {
  return (
    <label
      className={cn('text-xs font-medium text-slate-700 leading-none block', className)}
      {...props}
    >
      {children}
      {required && (
        <span className="ml-0.5 text-red-600" aria-hidden="true">
          *
        </span>
      )}
    </label>
  );
}
