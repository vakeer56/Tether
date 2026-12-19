export function formatINR(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return '—';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

export function formatHours(hours) {
  if (hours === null || hours === undefined || Number.isNaN(Number(hours))) {
    return '—';
  }
  const num = Number(hours);
  if (num < 1) {
    return `${Math.round(num * 60)} min`;
  }
  return `${num.toFixed(1)} h`;
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatRelativeTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  const diffMs = Date.now() - date.getTime();
  if (Number.isNaN(diffMs)) return '—';

  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function getStatusVariant(status) {
  const s = String(status || '').toLowerCase();
  if (['restored', 'verified', 'completed', 'accepted', 'fulfilled', 'confirmed', 'active'].includes(s)) {
    return 'success';
  }
  if (['critical', 'overdue', 'rejected', 'disputed', 'failed_to_restore'].includes(s)) {
    return 'danger';
  }
  if (
    [
      'pending',
      'pending_acceptance',
      'needs_clarification',
      'replacement_pending',
      'high',
      'identifying',
    ].includes(s)
  ) {
    return 'warning';
  }
  if (['dispatched', 'received', 'replacement_dispatched', 'replacement_received', 'submitted', 'identified'].includes(s)) {
    return 'info';
  }
  return 'secondary';
}

export function formatStatusLabel(status) {
  if (!status) return '—';
  return String(status)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}
