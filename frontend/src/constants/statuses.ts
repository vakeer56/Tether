export const GENERATED_ASSETS = {
  authCampus: '/src/assets/images/auth_industrial_campus_1797675502171.jpg',
  inspectionBearing: '/src/assets/images/inspection_spindle_assembly_1797675504791.jpg',
  inventoryGearbox: '/src/assets/images/inventory_gearbox_unit_1797675504548.jpg',
  inventoryHydraulic: '/src/assets/images/inventory_hydraulic_manifold_1797675505469.jpg',
} as const;

export const EMERGENCY_STATUS_LABELS: Record<string, string> = {
  created: 'Created',
  draft: 'Draft',
  submitted: 'Submitted',
  identifying: 'AI Identifying',
  needs_clarification: 'Needs Clarification',
  clarification_required: 'Clarification Required',
  confirmed: 'Specs Confirmed',
  matching: 'Matching Suppliers',
  matched: 'Matches Available',
  reserved: 'Reserved',
  lending_active: 'Lending Active',
  dispatched: 'In Transit',
  restored: 'Production Restored',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const URGENCY_LABELS: Record<string, string> = {
  critical: 'Critical · Line Stopped',
  high: 'High · Degraded Output',
  medium: 'Medium · Priority Maintenance',
  low: 'Low · Planned Window',
};

export const RESERVATION_STATUS_LABELS: Record<string, string> = {
  pending: 'Pending Confirmation',
  stock_confirmed: 'Stock Confirmed',
  accepted: 'Accepted',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  alternative_suggested: 'Alternative Suggested',
  fulfilled: 'Fulfilled',
};

export const LENDING_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  pending: 'Pending Approval',
  pending_acceptance: 'Pending Mutual Acceptance',
  active: 'Active · Ready to Dispatch',
  accepted: 'Agreement Accepted',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  dispatched: 'Component Dispatched',
  received: 'Received at Factory',
  replacement_pending: 'Replacement Pending',
  replacement_committed: 'Replacement Committed',
  replacement_dispatched: 'Replacement Dispatched',
  replacement_received: 'Replacement Received',
  completed: 'Verified & Replenished',
  disputed: 'Under Dispute',
  overdue: 'Overdue',
};

export const LENDING_JOURNEY_STEPS = [
  { key: 'accepted', label: 'Agreement Accepted', desc: 'Lender & factory terms confirmed' },
  { key: 'dispatched', label: 'Emergency Dispatch', desc: 'Borrowed component released' },
  { key: 'received', label: 'Factory Receipt', desc: 'Installed for production recovery' },
  { key: 'replacement_committed', label: 'Replacement Committed', desc: 'OEM replenishment scheduled' },
  { key: 'replacement_dispatched', label: 'Replacement Shipped', desc: 'Replenishment unit in transit' },
  { key: 'completed', label: 'Verified & Closed', desc: 'Lender inventory fully restored' },
] as const;

export const ORG_TYPE_LABELS: Record<string, string> = {
  factory: 'Manufacturing Facility',
  dealer: 'Spare-Part Dealer',
  warehouse: 'Regional Warehouse',
  repair_shop: 'Repair & Maintenance Shop',
  supplier: 'Industrial Supplier',
  distributor: 'Industrial Distributor',
};

export function getStatusTone(status?: string): 'cobalt' | 'green' | 'coral' | 'slate' {
  const s = (status || '').toLowerCase();
  if (
    s.includes('restored') ||
    s.includes('completed') ||
    s.includes('fulfilled') ||
    s.includes('verified') ||
    s.includes('available') ||
    s.includes('healthy') ||
    s.includes('ok') ||
    s.includes('accepted') ||
    s.includes('confirmed')
  ) {
    return 'green';
  }
  if (
    s.includes('critical') ||
    s.includes('overdue') ||
    s.includes('disput') ||
    s.includes('reject') ||
    s.includes('cancel') ||
    s.includes('out_of_stock') ||
    s.includes('error') ||
    s.includes('down')
  ) {
    return 'coral';
  }
  if (
    s.includes('identify') ||
    s.includes('clarif') ||
    s.includes('match') ||
    s.includes('dispatch') ||
    s.includes('transit') ||
    s.includes('pending') ||
    s.includes('reserv') ||
    s.includes('lending') ||
    s.includes('replacement')
  ) {
    return 'cobalt';
  }
  return 'slate';
}

export function toneTextClass(tone: 'cobalt' | 'green' | 'coral' | 'slate'): string {
  switch (tone) {
    case 'green':
      return 'text-[#168A68]';
    case 'coral':
      return 'text-[#E76F51]';
    case 'cobalt':
      return 'text-[#2457E6]';
    default:
      return 'text-[#64748B]';
  }
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return '—';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso;
  const diffMin = Math.round((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateIdempotencyKey(prefix = 'tether'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
