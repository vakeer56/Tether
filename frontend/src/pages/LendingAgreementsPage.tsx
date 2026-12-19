import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, ArrowRight, Handshake, RefreshCw, Search } from 'lucide-react';
import * as lendingApi from '../api/lendingApi';
import { formatApiError } from '../api/client';
import {
  formatDateTime,
  getStatusTone,
  LENDING_STATUS_LABELS,
  toneTextClass,
} from '../constants/statuses';
import { EmptyState, ErrorBanner } from '../components/common/UiFeedback';
import { EASE_OUT_EXPO, StaggerContainer, StaggerItem } from '../components/motion/MotionPrimitives';

type LendingTab = 'all' | 'incoming' | 'outgoing' | 'overdue';

export default function LendingAgreementsPage() {
  const prefersReduced = useReducedMotion();
  const [tab, setTab] = useState<LendingTab>('all');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const loadAgreements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data =
        tab === 'incoming'
          ? await lendingApi.listIncomingLending()
          : tab === 'outgoing'
          ? await lendingApi.listOutgoingLending()
          : tab === 'overdue'
          ? await lendingApi.listOverdueLending()
          : await lendingApi.listLendingAgreements();
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    loadAgreements();
  }, [loadAgreements]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((l) => {
      const hay = [
        l.agreementNumber,
        l.componentName,
        l.partNumber,
        l.borrowerOrganizationName,
        l.lenderOrganizationName,
        l.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, search]);

  return (
    <StaggerContainer className="space-y-7">
      <StaggerItem className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#64748B]">
            Replacement-Backed Mutual Aid
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
            Lending &amp; Recovery Agreements
          </h1>
          <p className="mt-1.5 text-sm text-[#64748B] max-w-2xl">
            Track emergency spare-part loans between industrial facilities from initial release through verified OEM replenishment.
          </p>
        </div>
        <Link
          to="/emergency-requests"
          className="group inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#172B3A] bg-white hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg transition-colors"
        >
          <span>Emergency Requests</span>
          <ArrowRight className="w-4 h-4 text-[#2457E6] transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      </StaggerItem>

      {/* Tabs + Search */}
      <StaggerItem className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-white border border-[#E2E8F0] rounded-lg p-1 gap-0.5">
          {(
            [
              { key: 'all', label: 'All Agreements' },
              { key: 'incoming', label: 'Incoming (Lender)' },
              { key: 'outgoing', label: 'Outgoing (Borrower)' },
              { key: 'overdue', label: 'Overdue' },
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
                    layoutId="lending-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className={`absolute inset-0 rounded-md ${
                      t.key === 'overdue' ? 'bg-[#E76F51]' : 'bg-[#2457E6]'
                    }`}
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
              placeholder="Search agreement, part, org…"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#2457E6] transition-colors"
            />
          </div>
          <button
            type="button"
            onClick={loadAgreements}
            className="p-2 bg-white border border-[#E2E8F0] rounded-lg text-[#64748B] hover:text-[#172B3A] transition-colors cursor-pointer"
            title="Refresh agreements"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </StaggerItem>

      {error && <ErrorBanner message={error} onRetry={loadAgreements} />}

      <AnimatePresence mode="wait">
        {loading ? (
          <motion.div
            key="lending-loading"
            initial={{ opacity: 0 }}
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
                <div className="h-6 w-28 rounded skeleton-shimmer" />
              </div>
            ))}
          </motion.div>
        ) : filtered.length === 0 ? (
          <motion.div
            key={`lending-empty-${tab}`}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          >
            <EmptyState
              icon={<Handshake className="w-5 h-5" />}
              title="No lending agreements found"
              description={
                tab === 'overdue'
                  ? 'No lending agreements are currently overdue.'
                  : 'Replacement-backed lending agreements are initiated directly from matched peer factories on an emergency request.'
              }
              action={
                <Link
                  to="/emergency-requests"
                  className="px-4 py-2 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg"
                >
                  Open Emergency Requests
                </Link>
              }
            />
          </motion.div>
        ) : (
          <motion.div
            key={`lending-list-${tab}`}
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
            className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] overflow-hidden"
          >
            {filtered.map((la, idx) => {
              const id = la._id || la.id;
              const isOverdue = la.status === 'overdue';
              const tone = getStatusTone(la.status);
              return (
                <motion.div
                  key={id}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: prefersReduced ? 0.12 : 0.28,
                    delay: prefersReduced ? 0 : Math.min(idx, 10) * 0.04,
                    ease: EASE_OUT_EXPO,
                  }}
                >
                  <Link
                    to={`/lending-agreements/${id}`}
                    className={`group block p-5 transition-colors ${
                      isOverdue
                        ? 'bg-[#E76F51]/[0.04] hover:bg-[#E76F51]/[0.08]'
                        : 'hover:bg-[#F7F7F2]/60'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <span className="font-mono font-semibold text-[#172B3A]">
                            {la.agreementNumber || id}
                          </span>
                          <span className="text-[#CBD5E1]">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold uppercase tracking-wide ${toneTextClass(
                              tone
                            )}`}
                          >
                            {isOverdue && <AlertTriangle className="w-3.5 h-3.5" />}
                            {LENDING_STATUS_LABELS[la.status] || la.status}
                          </span>
                          {la.replacementPurchaseOrder && (
                            <>
                              <span className="text-[#CBD5E1]">·</span>
                              <span className="font-mono text-[#64748B]">
                                PO {la.replacementPurchaseOrder}
                              </span>
                            </>
                          )}
                        </div>
                        <h2 className="mt-1.5 font-display text-base font-semibold text-[#172B3A] group-hover:text-[#2457E6] transition-colors">
                          {la.componentName || 'Borrowed Industrial Spare'}{' '}
                          {la.partNumber && (
                            <span className="font-mono text-xs font-normal text-[#64748B]">
                              ({la.partNumber})
                            </span>
                          )}
                        </h2>
                        <p className="mt-1 text-xs text-[#64748B]">
                          Lender:{' '}
                          <span className="font-medium text-[#172B3A]">
                            {la.lenderOrganizationName || 'Partner Plant'}
                          </span>{' '}
                          → Borrower:{' '}
                          <span className="font-medium text-[#172B3A]">
                            {la.borrowerOrganizationName || 'Requesting Plant'}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-6 shrink-0">
                        <div className="text-right">
                          <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Qty</div>
                          <div className="font-mono text-base font-semibold text-[#172B3A]">
                            {la.quantity ?? 1}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] uppercase tracking-wider text-[#64748B]">
                            Replenish Due
                          </div>
                          <div
                            className={`font-mono text-xs font-medium ${
                              isOverdue ? 'text-[#E76F51]' : 'text-[#172B3A]'
                            }`}
                          >
                            {formatDateTime(la.dueDate || la.expectedReplacementDate)}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#64748B] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[#2457E6]" />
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
