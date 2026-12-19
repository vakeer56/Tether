import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Loader2, ShieldCheck } from 'lucide-react';
import { updateOrganization } from '../../api/organizationApi.js';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.jsx';
import { EmptyState } from '../../components/ui/empty-state.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Input } from '../../components/ui/input.jsx';
import { Label } from '../../components/ui/label.jsx';
import { Select } from '../../components/ui/select.jsx';
import { Textarea } from '../../components/ui/textarea.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  ORGANIZATION_TYPE_LABELS,
  ORGANIZATION_TYPES,
  USER_ROLE_LABELS,
  VERIFICATION_STATUS_META,
} from '../../lib/constants.js';
import { getFieldErrors } from '../../lib/utils.js';

export function OrganizationProfilePage() {
  const { user, organization, refreshUser } = useAuth();
  const { toast } = useToast();

  const canEdit = user?.role === 'org_admin' || user?.role === 'admin';

  const [form, setForm] = useState({
    name: '',
    type: 'factory',
    address: '',
    longitude: '',
    latitude: '',
    phone: '',
    email: '',
    contactPerson: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (!organization) return;
    setForm({
      name: organization.name || '',
      type: organization.type || 'factory',
      address: organization.address || '',
      longitude: String(organization.location?.coordinates?.[0] ?? ''),
      latitude: String(organization.location?.coordinates?.[1] ?? ''),
      phone: organization.contact?.phone || '',
      email: organization.contact?.email || '',
      contactPerson: organization.contact?.contactPerson || '',
    });
  }, [organization]);

  if (!organization) {
    if (user?.role === 'admin') {
      return (
        <div className="space-y-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Platform Administration
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Signed in as {user.email} ({USER_ROLE_LABELS[user.role]}). Platform administrators are not attached to a single factory or supplier organization.
            </p>
          </div>
          <EmptyState
            icon={ShieldCheck}
            title="Manage registered organizations"
            description="Review organization profiles and approve or reject verification requests across the network."
            action={
              <Link to="/admin/organizations">
                <Button size="sm">Open Verification Queue</Button>
              </Link>
            }
          />
        </div>
      );
    }

    return (
      <div className="py-6">
        <EmptyState
          icon={Building2}
          title="No organization linked yet"
          description="Register your factory, dealer, warehouse, or repair shop to participate in the Tether recovery network."
          action={
            <Link to="/onboarding/organization">
              <Button size="sm">Register Organization</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const verificationMeta = VERIFICATION_STATUS_META[organization.verificationStatus] || {
    label: organization.verificationStatus,
    variant: 'secondary',
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canEdit) return;
    setError(null);
    setFieldErrors({});

    const lng = Number(form.longitude);
    const lat = Number(form.latitude);
    const nextFieldErrors = {};

    if (form.name.trim().length < 2) nextFieldErrors.name = 'Name must be at least 2 characters';
    if (form.address.trim().length < 5) nextFieldErrors.address = 'Address must be at least 5 characters';
    if (Number.isNaN(lng) || lng < -180 || lng > 180) nextFieldErrors.longitude = 'Invalid longitude';
    if (Number.isNaN(lat) || lat < -90 || lat > 90) nextFieldErrors.latitude = 'Invalid latitude';

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setSaving(true);
    try {
      await updateOrganization(organization._id, {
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
        title: 'Profile updated',
        description: 'Organization changes have been saved.',
      });
    } catch (err) {
      setError(err);
      setFieldErrors(getFieldErrors(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Organization Profile
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {ORGANIZATION_TYPE_LABELS[organization.type] || organization.type} · Your role:{' '}
            {USER_ROLE_LABELS[user?.role] || user?.role}
          </p>
        </div>
        <Badge variant={verificationMeta.variant}>{verificationMeta.label}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Facility &amp; Contact Information</CardTitle>
          <CardDescription>
            {canEdit
              ? 'Update your organization details below. Verification status is managed by platform administrators.'
              : 'Read-only view. Only your Organization Admin can update these details.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <ErrorBanner
              className="mb-5"
              title="Update failed"
              message={error.message}
              details={error.details}
            />
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="prof-name" required>
                  Organization name
                </Label>
                <Input
                  id="prof-name"
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  error={fieldErrors.name}
                  disabled={!canEdit || saving}
                />
                {fieldErrors.name && <p className="text-xs text-red-700">{fieldErrors.name}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prof-type" required>
                  Organization type
                </Label>
                <Select
                  id="prof-type"
                  name="type"
                  value={form.type}
                  onChange={handleChange}
                  disabled={!canEdit || saving}
                >
                  {ORGANIZATION_TYPES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prof-person">Contact person</Label>
                <Input
                  id="prof-person"
                  name="contactPerson"
                  value={form.contactPerson}
                  onChange={handleChange}
                  disabled={!canEdit || saving}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="prof-address" required>
                  Facility address
                </Label>
                <Textarea
                  id="prof-address"
                  name="address"
                  rows={2}
                  value={form.address}
                  onChange={handleChange}
                  error={fieldErrors.address}
                  disabled={!canEdit || saving}
                />
                {fieldErrors.address && (
                  <p className="text-xs text-red-700">{fieldErrors.address}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prof-lng" required>
                  Longitude
                </Label>
                <Input
                  id="prof-lng"
                  name="longitude"
                  type="number"
                  step="any"
                  value={form.longitude}
                  onChange={handleChange}
                  error={fieldErrors.longitude}
                  disabled={!canEdit || saving}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prof-lat" required>
                  Latitude
                </Label>
                <Input
                  id="prof-lat"
                  name="latitude"
                  type="number"
                  step="any"
                  value={form.latitude}
                  onChange={handleChange}
                  error={fieldErrors.latitude}
                  disabled={!canEdit || saving}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prof-phone" required>
                  Phone number
                </Label>
                <Input
                  id="prof-phone"
                  name="phone"
                  type="tel"
                  value={form.phone}
                  onChange={handleChange}
                  disabled={!canEdit || saving}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prof-email" required>
                  Contact email
                </Label>
                <Input
                  id="prof-email"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleChange}
                  disabled={!canEdit || saving}
                />
              </div>
            </div>

            {canEdit && (
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {saving ? 'Saving...' : 'Save changes'}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
