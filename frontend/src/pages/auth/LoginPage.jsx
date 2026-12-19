import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/button.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Input } from '../../components/ui/input.jsx';
import { Label } from '../../components/ui/label.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getFieldErrors } from '../../lib/utils.js';

const DEV_DEMO_ACCOUNTS = [
  { role: 'Factory A (Vidarbha CNC)', email: 'ananya@vidarbhacnc.local' },
  { role: 'Factory B (Nagpur Auto)', email: 'rohan@nagpurauto.local' },
  { role: 'Dealer (Central Bearings)', email: 'vikram@centralbearings.local' },
  { role: 'Platform Admin', email: 'admin@tether.local' },
];

const PHASE7_DEMO_ACCOUNTS = [
  { role: 'Factory A (Borrower)', email: 'factorya@vidarbhacnc.demo.local' },
  { role: 'Factory B (Lender)', email: 'factoryb@nagpurauto.demo.local' },
  { role: 'Spare-Part Dealer', email: 'sales@centralbearings.demo.local' },
  { role: 'Platform Admin', email: 'admin@tether.demo.local' },
];

export function LoginPage() {
  const { login, isAuthenticated, sessionExpired, clearSessionExpired } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = location.state?.from?.pathname || '/';

  const [form, setForm] = useState({ email: '', password: '' });
  const [demoSet, setDemoSet] = useState('dev');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (isAuthenticated) {
      navigate(fromPath, { replace: true });
    }
  }, [isAuthenticated, navigate, fromPath]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    clearSessionExpired();

    const nextFieldErrors = {};
    if (!form.email.trim()) nextFieldErrors.email = 'Email is required';
    if (!form.password) nextFieldErrors.password = 'Password is required';
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      const user = await login({
        email: form.email.trim(),
        password: form.password,
      });
      toast({
        variant: 'success',
        title: 'Signed in',
        description: `Welcome back, ${user.name}.`,
      });

      if (!user.organizationId && user.role !== 'admin') {
        navigate('/onboarding/organization', { replace: true });
      } else {
        navigate(fromPath, { replace: true });
      }
    } catch (err) {
      setError(err);
      setFieldErrors(getFieldErrors(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in to Tether"
      subtitle="Enter your organization credentials to access your recovery workspace."
    >
      {sessionExpired && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>Your session has expired. Please sign in again to continue.</span>
        </div>
      )}

      {error && (
        <ErrorBanner
          className="mb-4"
          title="Authentication failed"
          message={error.message}
          details={error.details}
        />
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="login-email" required>
            Work email
          </Label>
          <Input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="name@organization.com"
            value={form.email}
            onChange={handleChange}
            error={fieldErrors.email}
            disabled={submitting}
          />
          {fieldErrors.email && <p className="text-xs text-red-700">{fieldErrors.email}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="login-password" required>
            Password
          </Label>
          <Input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={form.password}
            onChange={handleChange}
            error={fieldErrors.password}
            disabled={submitting}
          />
          {fieldErrors.password && <p className="text-xs text-red-700">{fieldErrors.password}</p>}
        </div>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {submitting ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>

      <div className="mt-5 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
        Need an account?{' '}
        <Link to="/register" className="font-medium text-amber-700 hover:underline">
          Create an account
        </Link>
      </div>

      <div className="mt-5 rounded-md border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Demo Accounts (Click to fill email)
          </p>
          <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setDemoSet('dev')}
              className={`rounded px-1.5 py-0.5 font-medium cursor-pointer ${
                demoSet === 'dev' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              Dev DB
            </button>
            <button
              type="button"
              onClick={() => setDemoSet('phase7')}
              className={`rounded px-1.5 py-0.5 font-medium cursor-pointer ${
                demoSet === 'phase7' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              Phase 7 DB
            </button>
          </div>
        </div>
        <div className="mt-2 space-y-1">
          {(demoSet === 'dev' ? DEV_DEMO_ACCOUNTS : PHASE7_DEMO_ACCOUNTS).map((account) => (
            <button
              key={account.email}
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, email: account.email }))}
              className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <span className="font-medium">{account.role}</span>
              <span className="truncate font-mono text-[10px] text-slate-500 ml-2">
                {account.email}
              </span>
            </button>
          ))}
        </div>
      </div>
    </AuthLayout>
  );
}
