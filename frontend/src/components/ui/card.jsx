import { cn } from '../../lib/utils.js';

export function Card({ className, ...props }) {
  return (
    <div
      className={cn('rounded-md border border-slate-200 bg-white text-slate-900', className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }) {
  return (
    <div className={cn('flex flex-col space-y-1 border-b border-slate-100 px-5 py-4', className)} {...props} />
  );
}

export function CardTitle({ className, ...props }) {
  return (
    <h3 className={cn('text-sm font-semibold tracking-tight text-slate-900', className)} {...props} />
  );
}

export function CardDescription({ className, ...props }) {
  return <p className={cn('text-xs text-slate-500', className)} {...props} />;
}

export function CardContent({ className, ...props }) {
  return <div className={cn('px-5 py-4', className)} {...props} />;
}

export function CardFooter({ className, ...props }) {
  return (
    <div
      className={cn('flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3', className)}
      {...props}
    />
  );
}
