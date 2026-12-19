import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, BookmarkCheck, RefreshCw, Search } from 'lucide-react';
import * as reservationApi from '../api/reservationApi';
import { formatApiError } from '../api/client';
import {
  formatRelativeTime,
  getStatusTone,
  RESERVATION_STATUS_LABELS,
  toneTextClass,
} from '../constants/statuses';
import { EmptyState, ErrorBanner } from '../components/common/UiFeedback';
import {
  EASE_OUT_EXPO,
  StaggerContainer,
  StaggerItem,
} from '../components/motion/MotionPrimitives';

type ReservationTab = 'all' | 'incoming' | 'outgoing';

export default function ReservationsPage() {
  const [tab, setTab] = useState<ReservationTab>('all');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const loadReservations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data =
        tab === 'incoming'
          ? await reservationApi.listIncomingReservations()
          : tab === 'outgoing'
          ? await reservationApi.listOutgoingReservations()
          : await reservationApi.listReservations();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    loadReservations();
  }, [loadReservations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((r) => {
      const hay = [
        r.reservationNumber,
        r.componentName,
        r.partNumber,
        r.supplierOrganizationName,
        r.requestingOrganizationName,
        r.emergencyRequestNumber,
        r.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, search]);

  return (
    <StaggerContainer stagger={0.055} className="space-y-7">
      <StaggerItem>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#64748B]">
              Stock Holds &amp; Fulfillment
            </p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
              Spare-Part Reservations
            </h1>
            <p className="mt-1.5 text-sm text-[#64748B] max-w-2xl">
              Coordinate physical stock confirmations, acceptance decisions, alternative component
              proposals, and final handoffs.
            </p>
          </div>
          <Link
            to="/emergency-requests"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#172B3A] bg-white hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg"
          >
            <span>Browse Emergency Requests</span>
            <ArrowRight className="w-4 h-4 text-[#2457E6]" />
          </Link>
        </div>
      </StaggerItem>

      {/* Tabs with gliding active background + Search */}
      <StaggerItem>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex bg-white border border-[#E2E8F0] rounded-lg p-1 shadow-xs">
            {(
              [
                { key: 'all', label: 'All Reservations' },
                { key: 'incoming', label: 'Incoming (Supplier)' },
                { key: 'outgoing', label: 'Outgoing (Requesting)' },
              ] as const
            ).map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`relative px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-[#64748B] hover:text-[#172B3A]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="reservations-tab-pill"
                      transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                      className="absolute inset-0 bg-[#2457E6] rounded-md"
                    />
                  )}
                  <span className="relative z-10">{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search reservation, part, org…"
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6]"
              />
            </div>
            <button
              type="button"
              onClick={loadReservations}
              className="p-2 bg-white border border-[#E2E8F0] rounded-lg text-[#64748B] hover:text-[#172B3A] cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </StaggerItem>

      {error && <ErrorBanner message={error} onRetry={loadReservations} />}

      <AnimatePresence mode="wait">
        {loading ? (
          <motion.div
            key="res-loading"
            initial={{ opacity: 0.4 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]"
          >
            {[1, 2, 3].map((i) => (
              <div key={i} className="p-5 flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-56 rounded skeleton-shimmer" />
                  <div className="h-3 w-72 rounded skeleton-shimmer" />
                </div>
                <div className="h-6 w-24 rounded skeleton-shimmer" />
              </div>
            ))}
          </motion.div>
        ) : filtered.length === 0 ? (
          <motion.div key="res-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <EmptyState
              icon={<BookmarkCheck className="w-5 h-5" />}
              title="No reservations in this view"
              description="Reservations are created from verified supplier matches inside an emergency request."
              action={
                <Link
                  to="/emergency-requests"
                  className="px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg"
                >
                  View Emergency Requests
                </Link>
              }
            />
          </motion.div>
        ) : (
          <motion.div
            key={`res-list-${tab}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
            className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] shadow-xs overflow-hidden"
          >
            {filtered.map((res, idx) => {
              const id = res._id || res.id;
              const tone = getStatusTone(res.status);
              return (
                <motion.div
                  key={id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.26,
                    delay: Math.min(idx, 8) * 0.035,
                    ease: EASE_OUT_EXPO,
                  }}
                >
                  <Link
                    to={`/reservations/${id}`}
                    className="block p-5 hover:bg-[#F7F7F2]/70 transition-colors group"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <span className="font-mono font-semibold text-[#172B3A]">
                            {res.reservationNumber || id}
                          </span>
                          <span className="text-[#CBD5E1]">·</span>
                          <span
                            className={`font-semibold uppercase tracking-wide ${toneTextClass(tone)}`}
                          >
                            {RESERVATION_STATUS_LABELS[res.status] || res.status}
                          </span>
                          {res.emergencyRequestNumber && (
                            <>
                              <span className="text-[#CBD5E1]">·</span>
                              <span className="font-mono text-[#64748B]">
                                {res.emergencyRequestNumber}
                              </span>
                            </>
                          )}
                        </div>
                        <h2 className="mt-1.5 font-display text-base font-semibold text-[#172B3A] group-hover:text-[#2457E6] transition-colors">
                          {res.componentName || 'Reserved Spare Part'}{' '}
                          {res.partNumber && (
                            <span className="font-mono text-xs font-normal text-[#64748B]">
                              ({res.partNumber})
                            </span>
                          )}
                        </h2>
                        <p className="mt-1 text-xs text-[#64748B]">
                          {res.requestingOrganizationName || 'Requesting Plant'} →{' '}
                          <span className="font-medium text-[#172B3A]">
                            {res.supplierOrganizationName || 'Supplier'}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-6 shrink-0">
                        <div className="text-right">
                          <div className="text-[11px] uppercase tracking-wider text-[#64748B]">
                            Qty
                          </div>
                          <div className="font-mono text-base font-semibold text-[#172B3A]">
                            {res.requestedQuantity ?? res.quantity ?? 1}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] uppercase tracking-wider text-[#64748B]">
                            Updated
                          </div>
                          <div className="text-xs text-[#172B3A]">
                            {formatRelativeTime(res.updatedAt || res.createdAt)}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#64748B] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[#2457E6]" />
                      </div>
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </StaggerContainer>
  );
}
