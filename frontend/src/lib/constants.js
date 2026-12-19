export const TOKEN_STORAGE_KEY = 'tether_access_token';

export const USER_ROLE_LABELS = {
  admin: 'Platform Admin',
  org_admin: 'Organization Admin',
  member: 'Member',
};

export const ORGANIZATION_TYPES = [
  { value: 'factory', label: 'Factory' },
  { value: 'dealer', label: 'Spare-Part Dealer' },
  { value: 'warehouse', label: 'Warehouse' },
  { value: 'repair_shop', label: 'Repair Shop' },
];

export const ORGANIZATION_TYPE_LABELS = {
  factory: 'Factory',
  dealer: 'Spare-Part Dealer',
  warehouse: 'Warehouse',
  repair_shop: 'Repair Shop',
};

export const VERIFICATION_STATUS_META = {
  verified: { label: 'Verified', variant: 'success' },
  pending: { label: 'Pending Verification', variant: 'warning' },
  rejected: { label: 'Rejected', variant: 'danger' },
};

// Default map/coordinate reference for Hingna MIDC, Nagpur (from PROJECT_BRIEF.md)
export const DEFAULT_HINGNA_COORDINATES = {
  longitude: 78.9902,
  latitude: 21.0955,
};

export const INVENTORY_CATEGORIES = [
  'Bearing',
  'Motor',
  'Sensor',
  'Belt',
  'Valve',
  'Switch',
  'Other',
];

export const INVENTORY_CONDITIONS = [
  { value: 'new', label: 'New' },
  { value: 'refurbished', label: 'Refurbished' },
  { value: 'used_good', label: 'Used (Good)' },
];

export const INVENTORY_CONDITION_LABELS = {
  new: 'New',
  refurbished: 'Refurbished',
  used_good: 'Used (Good)',
};

export const INVENTORY_CRITICALITY_LEVELS = [
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'standard', label: 'Standard' },
];

export const URGENCY_LEVELS = [
  { value: 'critical', label: 'Critical (Line stopped)' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export const EMERGENCY_REQUEST_STATUSES = [
  'draft',
  'submitted',
  'identifying',
  'needs_clarification',
  'identified',
  'confirmed',
  'cancelled',
];

export const IMAGE_PURPOSES = [
  { value: 'component', label: 'Component photo' },
  { value: 'marking', label: 'Stamped marking / part number' },
  { value: 'nameplate', label: 'Machine nameplate' },
  { value: 'context', label: 'Installation context' },
];

export const BASELINE_SOURCES = [
  { value: 'user_provided', label: 'User provided' },
  { value: 'historical_average', label: 'Historical average' },
  { value: 'synthetic_demo_baseline', label: 'Synthetic demo baseline' },
];

export const COMPATIBILITY_META = {
  exact: {
    label: 'Exact Match',
    variant: 'success',
    shortLabel: 'Exact',
  },
  compatible_alternative: {
    label: 'Compatible Alternative',
    variant: 'info',
    shortLabel: 'Compatible Alt',
  },
  unverified_alternative: {
    label: 'Unverified Alternative',
    variant: 'warning',
    shortLabel: 'Unverified',
  },
  incompatible: {
    label: 'Incompatible',
    variant: 'danger',
    shortLabel: 'Incompatible',
  },
};

export const PHYSICAL_CONFIRMATION_META = {
  physically_confirmed: {
    label: 'Stock Physically Confirmed',
    variant: 'success',
  },
  unconfirmed: {
    label: 'Stock Unconfirmed',
    variant: 'secondary',
  },
  unavailable_reported: {
    label: 'Unavailable Reported',
    variant: 'danger',
  },
};
