import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, MapPin, Save, ShieldCheck } from 'lucide-react';
import * as organizationApi from '../api/organizationApi';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { getStatusTone, ORG_TYPE_LABELS, toneTextClass } from '../constants/statuses';
import { AnimatePresence, motion } from 'motion/react';
import LocationPickerMap from '../components/map/LocationPickerMap';
import { EmptyState, ErrorBanner } from '../components/common/UiFeedback';
import { EASE_OUT_EXPO, StaggerContainer, StaggerItem } from '../components/motion/MotionPrimitives';

const DEFAULT_COORDS: [number, number] = [78.9958, 21.1165];

export default function OrganizationProfilePage() {
  const { user, organization: authOrg, refreshUser } = useAuth();
  const orgId = authOrg?._id || (typeof user?.organizationId === 'string' ? user.organizationId : null);

  const [org, setOrg] = useState<any | null>(authOrg || null);
  const [loading, setLoading] = useState(Boolean(orgId));
  const [error, setError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState('factory');
  const [address, setAddress] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [coordinates, setCoordinates] = useState<[number, number]>(DEFAULT_COORDS);

  const hydrateForm = (data: any) => {
    setOrg(data);
    setName(data?.name || '');
    setType(data?.type || data?.organizationType || 'factory');
    setAddress(data?.address || '');
    setContactPerson(data?.contactPerson || '');
    setContactEmail(data?.contactEmail || '');
    setContactPhone(data?.contactPhone || '');
    const coords = data?.location?.coordinates;
    if (Array.isArray(coords) && coords.length === 2) {
      setCoordinates([Number(coords[0]), Number(coords[1])]);
    }
  };

  const loadOrganization = useCallback(async () => {
    if (!orgId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await organizationApi.getOrganization(orgId);
      hydrateForm(data);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    loadOrganization();
  }, [loadOrganization]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSaving(true);
    setError(null);
    setSavedBanner(false);
    try {
      const updated = await organizationApi.updateOrganization(orgId, {
        name: name.trim(),
        type,
        organizationType: type,
        address: address.trim(),
        contactPerson: contactPerson.trim() || undefined,
        contactEmail: contactEmail.trim() || undefined,
        contactPhone: contactPhone.trim() || undefined,
        location: {
          type: 'Point',
          coordinates,
        },
      });
      hydrateForm(updated);
      await refreshUser();
      setSavedBanner(true);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  if (!orgId && !loading) {
    return (
      <EmptyState
        icon={<Building2 className="w-5 h-5" />}
        title="No Organization Linked Yet"
        description="Complete facility onboarding to register your industrial location, unlock spare-part discovery, and participate in emergency lending."
        action={
          <Link
            to="/onboarding/organization"
            className="px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg"
          >
            Start Organization Onboarding
          </Link>
        }
      />
    );
  }

  if (loading) {
    return (
      <div className="space-y-6 max-w-4xl">
        <div className="h-8 w-64 rounded skeleton-shimmer" />
        <div className="h-72 rounded-xl skeleton-shimmer" />
      </div>
    );
  }

  const verificationStatus = org?.verificationStatus || 'pending';
  const tone = getStatusTone(verificationStatus);

  return (
    <StaggerContainer className="max-w-4xl space-y-8">
      <StaggerItem className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#64748B]">
            Industrial Network Identity
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
            {org?.name || 'Organization Profile'}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-[#64748B]">
              {ORG_TYPE_LABELS[org?.type || org?.organizationType] || 'Industrial Organization'}
            </span>
            <span className="text-[#CBD5E1]">·</span>
            <span className={`inline-flex items-center gap-1 font-semibold uppercase ${toneTextClass(tone)}`}>
              <ShieldCheck className="w-3.5 h-3.5" />
              {verificationStatus}
            </span>
          </div>
        </div>
      </StaggerItem>

      {error && <ErrorBanner message={error} onRetry={loadOrganization} />}

      <AnimatePresence>
        {savedBanner && (
          <motion.div
            key="saved-banner"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
            className="p-4 rounded-xl bg-white border border-[#168A68]/40 flex items-center gap-2.5 text-sm text-[#172B3A]"
          >
            <CheckCircle2 className="w-4 h-4 text-[#168A68] shrink-0" />
            <span>Facility profile and GeoJSON coordinates updated.</span>
          </motion.div>
        )}
      </AnimatePresence>

      <StaggerItem>
      <form onSubmit={handleSave} className="bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Organization Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Organization Type
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            >
              <option value="factory">Manufacturing Facility</option>
              <option value="supplier">Industrial Supplier</option>
              <option value="warehouse">Regional Warehouse</option>
              <option value="distributor">Industrial Distributor</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Contact Person
            </label>
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Contact Email
            </label>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Emergency Phone
            </label>
            <input
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Facility Address
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#2457E6]" />
            <h2 className="font-display text-sm font-semibold text-[#172B3A]">
              Registered Geographic Coordinates
            </h2>
          </div>
          <LocationPickerMap coordinates={coordinates} onChange={setCoordinates} heightClass="h-64" />
        </div>

        <div className="pt-4 border-t border-[#E2E8F0] flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving Profile…' : 'Save Organization Profile'}</span>
          </button>
        </div>
      </form>
      </StaggerItem>
    </StaggerContainer>
  );
}
