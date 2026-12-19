import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Building2, Loader2 } from 'lucide-react';
import { createOrganization } from '../../api/organizationApi.js';
import { Button } from '../../components/ui/button.jsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Input } from '../../components/ui/input.jsx';
import { Label } from '../../components/ui/label.jsx';
import { Select } from '../../components/ui/select.jsx';
import { Textarea } from '../../components/ui/textarea.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { DEFAULT_HINGNA_COORDINATES, ORGANIZATION_TYPES } from '../../lib/constants.js';
import { getFieldErrors } from '../../lib/utils.js';

export function OrganizationOnboardingPage() {
  const { user, organization, refreshUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    type: 'factory',
    address: '',
    longitude: String(DEFAULT_HINGNA_COORDINATES.longitude),
    latitude: String(DEFAULT_HINGNA_COORDINATES.latitude),
    phone: '',
    email: user?.email || '',
    contactPerson: user?.name || '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  // Users already linked to an organization go straight to their org profile
  if (organization && user?.role !== 'admin') {
    return <Navigate to="/organization" replace />;
  }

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

    const lng = Number(form.longitude);
    const lat = Number(form.latitude);
    const nextFieldErrors = {};

    if (form.name.trim().length < 2) nextFieldErrors.name = 'Organization name is required';
    if (form.address.trim().length < 5) nextFieldErrors.address = 'Address must be at least 5 characters';
    if (Number.isNaN(lng) || lng < -180 || lng > 180) {
      nextFieldErrors.longitude = 'Longitude must be between -180 and 180';
    }
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      nextFieldErrors.latitude = 'Latitude must be between -90 and 90';
    }
    if (form.phone.trim().length < 5) nextFieldErrors.phone = 'Phone number is required';
    if (!form.email.trim()) nextFieldErrors.email = 'Contact email is required';

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createOrganization({
        name: form.name.trim(),
        type: form.type,
        address: form.address.trim(),
        location: {
          type: 'Point',
          coordinates: [lng, lat],
        },
        contact: {
          phone: form.phone.trim(),
          email: form.email.trim(),
          contactPerson: form.contactPerson.trim(),
        },
      });

      await refreshUser();

      toast({
        variant: 'success',
        title: 'Organization registered',
        description: `${created.name} is now linked to your account and pending verification.`,
      });
      navigate('/organization', { replace: true });
    } catch (err) {
      setError(err);
      setFieldErrors(getFieldErrors(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700">
          <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
          Organization Onboarding
        </div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">
          Register your organization
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Creating an organization assigns you as its Organization Admin (`org_admin`). Coordinates default to Hingna MIDC, Nagpur and can be adjusted precisely.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Organization Details</CardTitle>
          <CardDescription>
            All newly registered organizations start with Pending Verification status until reviewed by a platform administrator.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <ErrorBanner
              className="mb-5"
              title="Could not register organization"
              message={error.message}
              details={error.details}
            />
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="org-name" required>
                  Organization name
                </Label>
                <Input
                  id="org-name"
                  name="name"
                  placeholder="e.g., Vidarbha Precision CNC Works"
                  value={form.name}
                  onChange={handleChange}
                  error={fieldErrors.name}
                  disabled={submitting}
                />
                {fieldErrors.name && <p className="text-xs text-red-700">{fieldErrors.name}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-type" required>
                  Organization type
                </Label>
                <Select
                  id="org-type"
                  name="type"
                  value={form.type}
                  onChange={handleChange}
                  error={fieldErrors.type}
                  disabled={submitting}
                >
                  {ORGANIZATION_TYPES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-contact-person">Primary contact person</Label>
                <Input
                  id="org-contact-person"
                  name="contactPerson"
                  placeholder="Full name"
                  value={form.contactPerson}
                  onChange={handleChange}
                  disabled={submitting}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="org-address" required>
                  Facility address
                </Label>
                <Textarea
                  id="org-address"
                  name="address"
                  rows={2}
                  placeholder="Plot number, industrial area, city, state, PIN"
                  value={form.address}
                  onChange={handleChange}
                  error={fieldErrors.address}
                  disabled={submitting}
                />
                {fieldErrors.address && (
                  <p className="text-xs text-red-700">{fieldErrors.address}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-longitude" required>
                  Longitude
                </Label>
                <Input
                  id="org-longitude"
                  name="longitude"
                  type="number"
                  step="any"
                  value={form.longitude}
                  onChange={handleChange}
                  error={fieldErrors.longitude}
                  disabled={submitting}
                />
                {fieldErrors.longitude && (
                  <p className="text-xs text-red-700">{fieldErrors.longitude}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-latitude" required>
                  Latitude
                </Label>
                <Input
                  id="org-latitude"
                  name="latitude"
                  type="number"
                  step="any"
                  value={form.latitude}
                  onChange={handleChange}
                  error={fieldErrors.latitude}
                  disabled={submitting}
                />
                {fieldErrors.latitude && (
                  <p className="text-xs text-red-700">{fieldErrors.latitude}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-phone" required>
                  Phone number
                </Label>
                <Input
                  id="org-phone"
                  name="phone"
                  type="tel"
                  placeholder="+91-712-2345101"
                  value={form.phone}
                  onChange={handleChange}
                  error={fieldErrors.phone || fieldErrors['contact.phone']}
                  disabled={submitting}
                />
                {(fieldErrors.phone || fieldErrors['contact.phone']) && (
                  <p className="text-xs text-red-700">
                    {fieldErrors.phone || fieldErrors['contact.phone']}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="org-email" required>
                  Contact email
                </Label>
                <Input
                  id="org-email"
                  name="email"
                  type="email"
                  placeholder="ops@organization.com"
                  value={form.email}
                  onChange={handleChange}
                  error={fieldErrors.email || fieldErrors['contact.email']}
                  disabled={submitting}
                />
                {(fieldErrors.email || fieldErrors['contact.email']) && (
                  <p className="text-xs text-red-700">
                    {fieldErrors.email || fieldErrors['contact.email']}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {submitting ? 'Registering...' : 'Register organization'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
