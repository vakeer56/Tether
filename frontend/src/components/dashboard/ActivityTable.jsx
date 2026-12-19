import { Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import { Badge } from '../ui/badge.jsx';
import { EmptyState } from '../ui/empty-state.jsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table.jsx';
import {
  formatRelativeTime,
  formatStatusLabel,
  getStatusVariant,
} from '../../lib/formatters.js';

const ENTITY_LABELS = {
  emergency_request: 'Request',
  reservation: 'Reservation',
  lending_agreement: 'Lending',
  notification: 'Alert',
};

function getActivityHref(item) {
  if (!item?.entityId) return null;
  if (item.entityType === 'emergency_request') return `/emergency-requests/${item.entityId}`;
  if (item.entityType === 'reservation') return `/reservations/${item.entityId}`;
  if (item.entityType === 'lending_agreement') return `/lending-agreements/${item.entityId}`;
  if (item.entityType === 'notification') return '/notifications';
  return null;
}

export function ActivityTable({ activities, emptyTitle = 'No recent activity', emptyDescription }) {
  if (!activities || activities.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title={emptyTitle}
        description={
          emptyDescription ||
          'Operational events across requests, reservations, and lending agreements will appear here.'
        }
      />
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Event</TableHead>
          <TableHead className="hidden sm:table-cell">Module</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Time</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {activities.map((item, idx) => {
          const href = getActivityHref(item);
          return (
            <TableRow key={`${item.entityType}-${item.entityId}-${idx}`}>
              <TableCell>
                {href ? (
                  <Link
                    to={href}
                    className="font-medium text-slate-900 hover:text-amber-700 hover:underline text-xs block"
                  >
                    {item.title}
                  </Link>
                ) : (
                  <div className="font-medium text-slate-900 text-xs">{item.title}</div>
                )}
                {item.subtitle && (
                  <div className="mt-0.5 text-[11px] text-slate-500 max-w-md truncate">
                    {item.subtitle}
                  </div>
                )}
              </TableCell>
              <TableCell className="hidden sm:table-cell text-xs text-slate-600">
                {ENTITY_LABELS[item.entityType] || item.entityType}
              </TableCell>
              <TableCell>
                <Badge variant={getStatusVariant(item.status)}>
                  {formatStatusLabel(item.status)}
                </Badge>
              </TableCell>
              <TableCell className="text-right text-xs text-slate-500 whitespace-nowrap">
                {formatRelativeTime(item.timestamp)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
