import { cva } from 'class-variance-authority';
import { cn } from '../../lib/utils.js';

const badgeVariants = cva(
  'inline-flex items-center rounded px-2 py-0.5 text-xs font-medium border whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'bg-slate-900 text-white border-slate-900',
        secondary: 'bg-slate-100 text-slate-700 border-slate-200',
        success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        warning: 'bg-amber-50 text-amber-800 border-amber-200',
        danger: 'bg-red-50 text-red-800 border-red-200',
        info: 'bg-sky-50 text-sky-800 border-sky-200',
        outline: 'bg-transparent text-slate-700 border-slate-300',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  }
);

export function Badge({ className, variant, ...props }) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
