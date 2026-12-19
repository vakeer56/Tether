import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/button.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Input } from '../../components/ui/input.jsx';
import { Label } from '../../components/ui/label.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getFieldErrors } from '../../lib/utils.js';

export function RegisterPage() {
  const { register, isAuthenticated } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, navigate]);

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

    const nextFieldErrors = {};
    if (form.name.trim().length < 2) {
      nextFieldErrors.name = 'Full name must be at least 2 characters';
    }
    if (!form.email.trim()) {
      nextFieldErrors.email = 'Email is required';
    }
    if (form.password.length < 6) {
      nextFieldErrors.password = 'Password must be at least 6 characters';
    }
    if (form.password !== form.confirmPassword) {
      nextFieldErrors.confirmPassword = 'Passwords do not match';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      toast({
        variant: 'success',
        title: 'Account created',
        description: 'Next, register your organization to join the recovery network.',
      });
      navigate('/onboarding/organization', { replace: true });
    } catch (err) {
      setError(err);
      setFieldErrors(getFieldErrors(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Register as an organization user. You will link or create your organization next."
    >
      {error && (
        <ErrorBanner
          className="mb-4"
          title="Registration failed"
          message={error.message}
          details={error.details}
        />
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="register-name" required>
            Full name
          </Label>
          <Input
            id="register-name"
            name="name"
            autoComplete="name"
            placeholder="e.g., Ananya Deshmukh"
            value={form.name}
            onChange={handleChange}
            error={fieldErrors.name}
            disabled={submitting}
          />
          {fieldErrors.name && <p className="text-xs text-red-700">{fieldErrors.name}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-email" required>
            Work email
          </Label>
          <Input
            id="register-email"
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
          <Label htmlFor="register-password" required>
            Password
          </Label>
          <Input
            id="register-password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Minimum 6 characters"
            value={form.password}
            onChange={handleChange}
            error={fieldErrors.password}
            disabled={submitting}
          />
          {fieldErrors.password && <p className="text-xs text-red-700">{fieldErrors.password}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="register-confirm" required>
            Confirm password
          </Label>
          <Input
            id="register-confirm"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter password"
            value={form.confirmPassword}
            onChange={handleChange}
            error={fieldErrors.confirmPassword}
            disabled={submitting}
          />
          {fieldErrors.confirmPassword && (
            <p className="text-xs text-red-700">{fieldErrors.confirmPassword}</p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {submitting ? 'Creating account...' : 'Create account'}
        </Button>
      </form>

      <div className="mt-5 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-amber-700 hover:underline">
          Sign in
        </Link>
      </div>
    </AuthLayout>
  );
}
