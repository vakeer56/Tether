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
