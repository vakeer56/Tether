import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from './button.jsx';
import { cn } from '../../lib/utils.js';

export function ErrorBanner({ title = 'Something went wrong', message, details, onRetry, className }) {
  return (
    <div
      role="alert"
      className={cn(
        'rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900',
        className
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-red-900">{title}</p>
          {message && <p className="mt-0.5 text-xs text-red-800">{message}</p>}
          {Array.isArray(details) && details.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-red-800">
              {details.map((item, idx) => (
                <li key={idx}>
                  {item.field ? <span className="font-medium">{item.field}: </span> : null}
                  {item.message}
                </li>
              ))}
            </ul>
          )}
        </div>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry} className="shrink-0 border-red-200 text-red-800 hover:bg-red-100">
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}
