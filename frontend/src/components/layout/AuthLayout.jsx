import { CheckCircle2 } from 'lucide-react';

const CAPABILITIES = [
  'Structured spare-part identification from breakdown reports',
  'Compatibility-filtered search across nearby industrial inventory',
  'Atomic reservation holds that prevent overbooking',
  'Replacement-backed lending agreements with full audit trails',
];

export function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="flex min-h-screen bg-stone-50">
      {/* Left industrial brand panel */}
      <div className="hidden lg:flex lg:w-[440px] xl:w-[480px] flex-col justify-between bg-slate-950 p-10 text-slate-200 border-r border-slate-800 shrink-0">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-amber-600 text-xs font-bold text-white">
              TR
            </div>
            <div>
              <div className="text-base font-semibold tracking-tight text-white leading-none">
                Tether
              </div>
              <div className="mt-0.5 text-[10px] uppercase tracking-widest text-slate-400">
                Industrial Recovery Network
              </div>
            </div>
          </div>

          <h1 className="mt-10 text-2xl font-semibold tracking-tight text-white leading-snug">
            Locate critical spare parts nearby and minimize unplanned downtime.
          </h1>
          <p className="mt-3 text-sm text-slate-400 leading-relaxed">
            Connect manufacturing plants, spare-part dealers, warehouses, and repair shops across Hingna MIDC through verified shared inventory and replacement-backed lending.
          </p>

          <ul className="mt-8 space-y-3">
            {CAPABILITIES.map((text) => (
              <li key={text} className="flex items-start gap-2.5 text-xs text-slate-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="border-t border-slate-800 pt-4 text-[11px] text-slate-500">
          Demo geography: Hingna MIDC, Nagpur, Maharashtra, India
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-amber-600 text-xs font-bold text-white">
              TR
            </div>
            <span className="text-base font-semibold tracking-tight text-slate-900">Tether</span>
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
            <div className="mb-6">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h2>
              {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
            </div>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
