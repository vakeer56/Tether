import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ImagePlus, Loader2, Plus, ScanSearch, Sparkles, Trash2 } from 'lucide-react';
import {
  createEmergencyRequest,
  getEmergencyRequest,
  identifyEmergencyRequest,
  listEmergencyRequests,
} from '../api/emergencyRequestApi';
import { formatApiError } from '../api/client';
import { AiIdentificationPanel } from '../components/AiIdentificationPanel';
import { ErrorBanner } from '../components/common/UiFeedback';
import { StaggerContainer, StaggerItem } from '../components/motion/MotionPrimitives';
import { EMERGENCY_STATUS_LABELS } from '../constants/statuses';

interface DraftPhoto {
  id: string;
  file: File;
  previewUrl: string;
  purpose: 'component' | 'nameplate' | 'marking' | 'context';
}

export default function AiIdentifyPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get('requestId') || '';

  const [requests, setRequests] = useState<any[]>([]);
  const [selectedRequest, setSelectedRequest] = useState<any | null>(null);
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Quick AI Identification form (works even with 0 existing requests)
  const [machineName, setMachineName] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [urgency, setUrgency] = useState<'critical' | 'high' | 'medium' | 'low'>('critical');
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listEmergencyRequests({ limit: 30 });
      const items = res.items || [];
      setRequests(items);

      if (items.length === 0) {
        setSelectedRequest(null);
        setMode('new');
      } else {
        const target =
          items.find((r: any) => (r._id || r.id) === requestedId) ||
          items.find((r: any) => r.status !== 'cancelled' && r.status !== 'restored') ||
          items[0];
        const full = await getEmergencyRequest(target._id || target.id);
        setSelectedRequest(full);
        setMode('existing');
      }
    } catch (err) {
      setError(formatApiError(err, 'Unable to load emergency requests for identification.').message);
    } finally {
      setLoading(false);
    }
  }, [requestedId]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleSelectRequest = async (id: string) => {
    if (!id) return;
    setError(null);
    setSearchParams({ requestId: id }, { replace: true });
    try {
      const full = await getEmergencyRequest(id);
      setSelectedRequest(full);
      setMode('existing');
    } catch (err) {
      setError(formatApiError(err, 'Unable to load selected request.').message);
    }
  };

  const handleAddPhotos = (files: FileList | null) => {
    if (!files) return;
    const valid = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (!valid.length) return;
    const next: DraftPhoto[] = valid.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      purpose: 'nameplate',
    }));
    setPhotos((prev) => [...prev, ...next].slice(0, 5));
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleCreateAndIdentify = async (e: FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 10) {
      setError('Please enter at least 10 characters describing the failed component.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      let payload: Record<string, any> | FormData;
      if (photos.length > 0) {
        const fd = new FormData();
        fd.append('machineName', machineName.trim() || 'Industrial Equipment');
        fd.append('breakdownDescription', description.trim());
        fd.append('quantity', String(quantity));
        fd.append('urgency', urgency);
        photos.forEach((p) => {
          fd.append('images', p.file);
          fd.append('imagePurposes', p.purpose);
        });
        payload = fd;
      } else {
        payload = {
          machineName: machineName.trim() || 'Industrial Equipment',
          breakdownDescription: description.trim(),
          quantity,
          urgency,
        };
      }

      const created = await createEmergencyRequest(payload);
      const newId = created._id || created.id;
      const identified = await identifyEmergencyRequest(newId);

      setRequests((prev) => [identified, ...prev.filter((r) => (r._id || r.id) !== newId)]);
      setSelectedRequest(identified);
      setMode('existing');
      setSearchParams({ requestId: newId }, { replace: true });
      setMachineName('');
      setDescription('');
      setPhotos([]);
    } catch (err) {
      setError(formatApiError(err, 'Failed to create request and run AI identification.').message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StaggerContainer className="space-y-6">
      {/* Header */}
      <StaggerItem className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2E8F0] pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-[#2457E6]">
            <ScanSearch className="w-3.5 h-3.5" />
            <span>Gemini Vision &amp; NLP Workspace</span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A]">
            AI Component Identification
          </h1>
          <p className="mt-1 text-sm text-[#64748B] max-w-2xl">
            Upload a nameplate photo or describe a failed industrial component to extract part
            numbers, manufacturer, specifications, and clarification questions before matching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {requests.length > 0 && (
            <select
              aria-label="Select emergency request"
              value={mode === 'existing' ? selectedRequest?._id || '' : '__new__'}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  setMode('new');
                } else {
                  handleSelectRequest(e.target.value);
                }
              }}
              className="px-3.5 py-2.5 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#172B3A] outline-none focus:border-[#2457E6] max-w-xs"
            >
              <option value="__new__">+ New AI Identification…</option>
              {requests.map((r) => (
                <option key={r._id || r.id} value={r._id || r.id}>
                  {r.requestNumber || r.requestId} · {r.componentName || r.machineName || 'Request'} (
                  {EMERGENCY_STATUS_LABELS[r.status] || r.status})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setMode(mode === 'new' && selectedRequest ? 'existing' : 'new')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{mode === 'new' && selectedRequest ? 'Back to Selected Request' : 'New Identification'}</span>
          </button>
        </div>
      </StaggerItem>

      {error && <ErrorBanner message={error} onRetry={loadRequests} />}

      {loading ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
          <div className="h-6 w-64 rounded skeleton-shimmer" />
          <div className="h-44 rounded-xl skeleton-shimmer" />
        </div>
      ) : mode === 'new' || !selectedRequest ? (
        <StaggerItem>
          <form
            onSubmit={handleCreateAndIdentify}
            className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#172B3A]">
                  Identify a Failed Spare Part
                </h2>
                <p className="mt-1 text-sm text-[#64748B]">
                  Describe the failure or attach a photo of the bearing, motor, sensor, or valve.
                  Tether creates an emergency request and runs Gemini AI extraction immediately.
                </p>
              </div>
              <Link
                to="/emergency-requests/new"
                className="text-xs font-medium text-[#2457E6] hover:underline whitespace-nowrap"
              >
                Full 3-step form →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-1">
                <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                  Affected Machine / Line
                </label>
                <input
                  type="text"
                  value={machineName}
                  onChange={(e) => setMachineName(e.target.value)}
                  placeholder="e.g., CNC Spindle VMC-850"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:border-[#2457E6] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                  Urgency Level
                </label>
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:border-[#2457E6] outline-none"
                >
                  <option value="critical">Critical · Line Stopped</option>
                  <option value="high">High · Degraded Output</option>
                  <option value="medium">Medium · Priority Maintenance</option>
                  <option value="low">Low · Planned Window</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                  Required Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:border-[#2457E6] outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                Natural-Language Component Description *
              </label>
              <textarea
                rows={4}
                required
                minLength={10}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Our CNC machine main spindle bearing seized during high-speed cutting. Need 2 replacement SKF 6205-2RS1 deep groove ball bearings urgently."
                className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg focus:bg-white focus:border-[#2457E6] outline-none resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B3A] mb-1.5">
                Component / Nameplate Photographs (optional, up to 5)
              </label>
              <label className="flex flex-col items-center justify-center gap-2 p-6 border-2 border-dashed border-[#CBD5E1] hover:border-[#2457E6] rounded-xl bg-[#F7F7F2]/60 cursor-pointer transition-colors">
                <ImagePlus className="w-6 h-6 text-[#2457E6]" />
                <span className="text-xs font-medium text-[#172B3A]">
                  Click to upload nameplate or component photo (JPG, PNG, WebP)
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => handleAddPhotos(e.target.files)}
                />
              </label>

              {photos.length > 0 && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {photos.map((p) => (
                    <div
                      key={p.id}
                      className="relative rounded-lg border border-[#E2E8F0] overflow-hidden bg-white"
                    >
                      <img src={p.previewUrl} alt={p.file.name} className="w-full h-24 object-cover" />
                      <div className="p-2 flex items-center justify-between gap-1">
                        <select
                          value={p.purpose}
                          onChange={(e) =>
                            setPhotos((prev) =>
                              prev.map((x) =>
                                x.id === p.id ? { ...x, purpose: e.target.value as any } : x
                              )
                            )
                          }
                          className="text-[11px] bg-[#F7F7F2] border border-[#E2E8F0] rounded px-1.5 py-0.5 text-[#172B3A]"
                        >
                          <option value="nameplate">Nameplate</option>
                          <option value="component">Component</option>
                          <option value="marking">Marking</option>
                          <option value="context">Context</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => removePhoto(p.id)}
                          aria-label="Remove photo"
                          className="p-1 text-[#E76F51] hover:bg-[#E76F51]/10 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E2E8F0]">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg shadow-xs disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Running Gemini AI Identification…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Create Request &amp; Run AI Identification</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </StaggerItem>
      ) : (
        <StaggerItem className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#64748B]">
              Active Request:{' '}
              <span className="font-mono font-semibold text-[#172B3A]">
                {selectedRequest.requestNumber || selectedRequest.requestId}
              </span>
              {' · '}
              <span className="text-[#172B3A] font-medium">
                {selectedRequest.componentName || selectedRequest.machineName || 'Pending Identification'}
              </span>
            </div>
            <Link
              to={`/emergency-requests/${selectedRequest._id || selectedRequest.id}`}
              className="text-xs font-semibold text-[#2457E6] hover:underline"
            >
              Open Full Request Detail →
            </Link>
          </div>

          <AiIdentificationPanel
            request={selectedRequest}
            onUpdated={(next) => {
              setSelectedRequest(next);
              setRequests((prev) =>
                prev.map((r) => ((r._id || r.id) === (next._id || next.id) ? next : r))
              );
            }}
            onProceedToSuppliers={() =>
              navigate(`/supplier-network?requestId=${selectedRequest._id || selectedRequest.id}`)
            }
          />
        </StaggerItem>
      )}
    </StaggerContainer>
  );
}
