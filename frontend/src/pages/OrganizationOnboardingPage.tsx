import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, CheckCircle2, MapPin } from 'lucide-react';
import * as organizationApi from '../api/organizationApi';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import LocationPickerMap from '../components/map/LocationPickerMap';
import { ErrorBanner } from '../components/common/UiFeedback';
import { StaggerContainer, StaggerItem } from '../components/motion/MotionPrimitives';

// Default Hingna MIDC, Nagpur industrial corridor [lng, lat]
const DEFAULT_COORDS: [number, number] = [78.9958, 21.1165];

export default function OrganizationOnboardingPage() {
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();

  const [name, setName] = useState('');
  const [type, setType] = useState<'factory' | 'dealer' | 'warehouse' | 'repair_shop'>('factory');
  const [address, setAddress] = useState('');
  const [contactPerson, setContactPerson] = useState(user?.name || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactPhone, setContactPhone] = useState('');
  const [coordinates, setCoordinates] = useState<[number, number]>(DEFAULT_COORDS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !address.trim()) {
      setError('Organization name and industrial address are required.');
      return;
    }
    if (!contactEmail.trim()) {
      setError('Dispatch / operations email is required.');
      return;
    }
    if (contactPhone.trim().length < 5) {
      setError('Please enter a valid 24/7 emergency phone number (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await organizationApi.createOrganization({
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
      await refreshUser();
      navigate('/', { replace: true });
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StaggerContainer className="max-w-4xl mx-auto space-y-8">
      <StaggerItem className="border-b border-[#E2E8F0] pb-6">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#2457E6]">
          Organization Onboarding
        </p>
        <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
          Register Your Industrial Facility
        </h1>
        <p className="mt-1.5 text-sm text-[#64748B] max-w-2xl">
          Connect your factory, warehouse, or supplier depot to the Tether regional spare-part recovery network. Accurate coordinates power distance-ranked emergency matching.
        </p>
      </StaggerItem>

      {error && <ErrorBanner title="Onboarding Error" message={error} />}

      <StaggerItem>
      <form onSubmit={handleSubmit} className="bg-white border border-[#E2E8F0] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Organization / Facility Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Vidarbha Precision Machining Plant"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Facility Role *
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as any)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            >
              <option value="factory">Manufacturing Facility</option>
              <option value="dealer">Spare-Part Dealer</option>
              <option value="warehouse">Regional Warehouse</option>
              <option value="repair_shop">Repair &amp; Maintenance Shop</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Primary Operations Contact
            </label>
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="Maintenance lead or depot manager"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Dispatch / Operations Email *
            </label>
            <input
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="ops@facility.example"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              24/7 Emergency Phone *
            </label>
            <input
              type="tel"
              required
              minLength={5}
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+91 712 245 0190"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
              Industrial Estate Address *
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Plot C-18, Hingna MIDC Industrial Area, Nagpur 440016"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
            />
          </div>
        </div>

        {/* GeoJSON Location Picker */}
        <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#2457E6]" />
            <h2 className="font-display text-sm font-semibold text-[#172B3A]">
              Pinpoint Facility Coordinates (GeoJSON Point)
            </h2>
          </div>

          <LocationPickerMap coordinates={coordinates} onChange={setCoordinates} heightClass="h-72" />

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Longitude (coordinates[0])
              </label>
              <input
                type="number"
                step="0.000001"
                value={coordinates[0]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) setCoordinates([v, coordinates[1]]);
                }}
                className="w-full px-3 py-2 text-xs font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Latitude (coordinates[1])
              </label>
              <input
                type="number"
                step="0.000001"
                value={coordinates[1]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) setCoordinates([coordinates[0], v]);
                }}
                className="w-full px-3 py-2 text-xs font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-[#64748B]">
            <Building2 className="w-4 h-4 text-[#2457E6]" />
            <span>New facilities start in pending verification until reviewed by network admins.</span>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{submitting ? 'Registering Facility…' : 'Complete Onboarding'}</span>
          </button>
        </div>
      </form>
      </StaggerItem>
    </StaggerContainer>
  );
}
