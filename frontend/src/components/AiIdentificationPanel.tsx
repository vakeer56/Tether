import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Cpu,
  ImageOff,
  Loader2,
  ScanSearch,
  Send,
} from 'lucide-react';
import {
  clarifyEmergencyRequest,
  confirmEmergencyRequest,
  fetchRequestImageBlobUrl,
  identifyEmergencyRequest,
} from '../api/emergencyRequestApi';
import { formatApiError, isDemoMode } from '../api/client';
import { ErrorBanner } from './common/UiFeedback';
import { EASE_OUT_EXPO } from './motion/MotionPrimitives';

interface AiIdentificationPanelProps {
  request: any;
  onUpdated: (nextReq: any) => void;
  onProceedToSuppliers: () => void;
}

export function AiIdentificationPanel({
  request,
  onUpdated,
  onProceedToSuppliers,
}: AiIdentificationPanelProps) {
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const [identifying, setIdentifying] = useState(false);
  const [demoScanPreview, setDemoScanPreview] = useState(false);
  const [clarifying, setClarifying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [selectedCandidateIdx, setSelectedCandidateIdx] = useState(0);
  const [scanGeneration, setScanGeneration] = useState(0);

  const demoActive = isDemoMode();
  const images: any[] = request?.images || [];
  const ai = request?.aiIdentification || null;
  const candidates: any[] = ai?.candidates || [];
  const questions: any[] = ai?.clarificationQuestions || [];

  // Authenticated blob loading for protected request images
  useEffect(() => {
    let active = true;
    const createdBlobs: string[] = [];

    async function loadImages() {
      const next: Record<string, string> = {};
      for (const img of images) {
        const rawUrl = img.url || img.imageUrl;
        if (!rawUrl) continue;
        try {
          const url = await fetchRequestImageBlobUrl(rawUrl);
          if (url.startsWith('blob:') && url !== rawUrl) createdBlobs.push(url);
          next[img.id || rawUrl] = url;
        } catch {
          // Leave unresolved for clean fallback
        }
      }
      if (active) setResolvedUrls(next);
    }

    if (images.length > 0) loadImages();
    return () => {
      active = false;
      createdBlobs.forEach((b) => URL.revokeObjectURL(b));
    };
  }, [request?._id, images.length]);

  useEffect(() => {
    const prefilled: Record<string, string> = {};
    questions.forEach((q: any) => {
      if (q.id && q.answer) prefilled[q.id] = q.answer;
    });
    setAnswers((prev) => ({ ...prefilled, ...prev }));
  }, [request?._id, questions.length]);

  const activeImage = images[selectedImageIdx];
  const activeImageUrl = activeImage
    ? resolvedUrls[activeImage.id || activeImage.url || activeImage.imageUrl] || activeImage.url
    : null;

  const handleRunIdentification = async () => {
    setIdentifying(true);
    setDemoScanPreview(false);
    setError(null);
    const startTs = performance.now();
    try {
      const updated = await identifyEmergencyRequest(request._id || request.id);
      // In Demonstration Mode, allow the machine-vision sweep to complete one visible pass cleanly
      if (demoActive) {
        const elapsed = performance.now() - startTs;
        const remaining = Math.max(0, 1450 - elapsed);
        if (remaining > 0) {
          await new Promise((resolve) => window.setTimeout(resolve, remaining));
        }
      }
      setScanGeneration((g) => g + 1);
      onUpdated(updated);
    } catch (err) {
      setError(formatApiError(err, 'AI identification service returned an error.').message);
    } finally {
      setIdentifying(false);
    }
  };

  const handleSubmitClarifications = async (e: React.FormEvent) => {
    e.preventDefault();
    setClarifying(true);
    setError(null);
    try {
      const updated = await clarifyEmergencyRequest(request._id || request.id, { answers });
      onUpdated(updated);
    } catch (err) {
      setError(formatApiError(err, 'Unable to submit clarification responses.').message);
    } finally {
      setClarifying(false);
    }
  };

  const handleConfirmSpecs = async () => {
    setConfirming(true);
    setError(null);
    const chosen = candidates[selectedCandidateIdx];
    try {
      const updated = await confirmEmergencyRequest(request._id || request.id, {
        componentName: chosen?.componentName || request.componentName,
        partNumber: chosen?.partNumber || request.partNumber,
        technicalSpecifications: {
          ...(request.technicalSpecifications || {}),
          ...(chosen?.extractedSpecs || {}),
        },
      });
      onUpdated(updated);
      onProceedToSuppliers();
    } catch (err) {
      setError(formatApiError(err, 'Unable to confirm component specifications.').message);
    } finally {
      setConfirming(false);
    }
  };

  const isConfirmed =
    request.status === 'confirmed' || request.status === 'matched' || request.status === 'restored';
  const isScanActive = identifying || (demoActive && demoScanPreview);

  return (
    <div className="space-y-6">
      {error && <ErrorBanner title="Identification Service Notice" message={error} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Machine-Vision Inspection Frame (6 cols) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
          className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-xs"
        >
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-bold text-[#172B3A]">
                Visual Component Inspection
              </h2>
              <p className="text-xs text-[#64748B]">
                {activeImage?.filename || 'Uploaded request inspection imagery'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {demoActive && !identifying && (
                <button
                  type="button"
                  onClick={() => setDemoScanPreview((v) => !v)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    demoScanPreview
                      ? 'bg-[#E8ECFC] border-[#2457E6]/40 text-[#2457E6]'
                      : 'bg-[#F7F7F2] border-[#E2E8F0] text-[#64748B] hover:text-[#172B3A]'
                  }`}
                >
                  {demoScanPreview ? 'Stop Scan Preview' : 'Preview Scan (Demo)'}
                </button>
              )}

              <button
                type="button"
                onClick={handleRunIdentification}
                disabled={identifying}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] disabled:opacity-60 rounded-lg shadow-xs cursor-pointer whitespace-nowrap"
              >
                {identifying ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Analyzing…</span>
                  </>
                ) : (
                  <>
                    <ScanSearch className="w-3.5 h-3.5" />
                    <span>{ai ? 'Re-run Identification' : 'Run AI Identification'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="relative aspect-[4/3] bg-[#F7F7F2] overflow-hidden">
            <AnimatePresence mode="wait">
              {activeImageUrl ? (
                <motion.img
                  key={activeImageUrl}
                  src={activeImageUrl}
                  alt={request.componentName || 'Uploaded component inspection'}
                  referrerPolicy="no-referrer"
                  initial={{ opacity: 0, scale: 1.03 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
                  className="w-full h-full object-cover"
                />
              ) : (
                <motion.div
                  key="no-image"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="w-full h-full flex flex-col items-center justify-center p-8 text-center"
                >
                  <ImageOff className="w-8 h-8 text-[#94A3B8]" />
                  <p className="mt-2 text-sm font-medium text-[#172B3A]">
                    No component images attached
                  </p>
                  <p className="mt-1 text-xs text-[#64748B] max-w-xs">
                    You can still run text-based identification using the submitted technical
                    specifications and machinery description.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Machine-Vision Scanning Overlay — STRICTLY active only during live identification OR explicit demo preview */}
            <AnimatePresence>
              {isScanActive && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                  className="pointer-events-none absolute inset-0 bg-[#172B3A]/18"
                >
                  {/* Precision corner registration reticles */}
                  <div className="vision-reticle absolute inset-5">
                    <span className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-white/90 rounded-tl-xs" />
                    <span className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-white/90 rounded-tr-xs" />
                    <span className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-white/90 rounded-bl-xs" />
                    <span className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-white/90 rounded-br-xs" />
                  </div>

                  {/* Luminous cobalt scan sweep with soft trailing gradient wash */}
                  <div className="vision-scan-sweep" />

                  <div className="absolute bottom-4 left-4 right-4 bg-white/95 backdrop-blur-xs border border-[#E2E8F0] rounded-lg px-3.5 py-2.5 flex items-center justify-between text-xs shadow-sm">
                    <span className="font-medium text-[#172B3A] inline-flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2457E6]" />
                      {identifying
                        ? 'Querying Tether AI identification service…'
                        : 'Demonstration Mode · Visual scan preview'}
                    </span>
                    <span className="font-mono text-[#64748B]">
                      {request.requestNumber || request._id}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {images.length > 1 && (
            <div className="p-3 border-t border-[#E2E8F0] flex items-center gap-2 overflow-x-auto">
              {images.map((img, idx) => (
                <button
                  key={img.id || idx}
                  type="button"
                  onClick={() => setSelectedImageIdx(idx)}
                  className={`w-16 h-12 rounded-lg overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                    idx === selectedImageIdx
                      ? 'border-[#2457E6] scale-[1.03]'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={resolvedUrls[img.id || img.url] || img.url}
                    alt={img.filename || `Image ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {ai && (
            <div className="px-5 py-3 border-t border-[#E2E8F0] bg-[#F7F7F2]/70 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#2457E6]" />
                <span>Source: {ai.source || 'Backend AI Service'}</span>
              </span>
              {ai.fallbackUsed && (
                <span className="font-medium text-[#E76F51]">Fallback mode active</span>
              )}
            </div>
          )}
        </motion.div>

        {/* Right: Returned Candidates, Clarification & Human Confirmation (6 cols) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.06, ease: EASE_OUT_EXPO }}
          className="lg:col-span-6 space-y-5"
        >
          {/* Candidates with animated selection border & progressive specs reveal */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs">
            <h3 className="font-display text-base font-bold text-[#172B3A]">
              Candidate Component Matches
            </h3>
            <p className="mt-1 text-xs text-[#64748B]">
              Review returned candidates and verify technical specifications before locking matches.
            </p>

            {candidates.length === 0 ? (
              <div className="mt-4 p-4 rounded-xl bg-[#F7F7F2] border border-[#E2E8F0] text-sm text-[#64748B]">
                No AI candidates returned yet. Trigger identification above to query the backend
                vision service.
              </div>
            ) : (
              <div key={scanGeneration} className="mt-4 space-y-3">
                {candidates.map((cand, idx) => {
                  const selected = idx === selectedCandidateIdx;
                  const specEntries = cand.extractedSpecs
                    ? Object.entries(cand.extractedSpecs)
                    : [];
                  return (
                    <motion.button
                      key={`${cand.partNumber || idx}-${scanGeneration}`}
                      type="button"
                      onClick={() => setSelectedCandidateIdx(idx)}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.32,
                        delay: idx * 0.07,
                        ease: EASE_OUT_EXPO,
                      }}
                      className={`relative w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                        selected
                          ? 'border-transparent bg-[#E8ECFC]/40'
                          : 'border-[#E2E8F0] hover:border-[#CBD5E1] bg-white'
                      }`}
                    >
                      {/* Smoothly gliding cobalt selection border */}
                      {selected && (
                        <motion.span
                          layoutId="ai-candidate-ring"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="pointer-events-none absolute inset-0 rounded-xl border-2 border-[#2457E6]"
                        />
                      )}

                      <div className="relative z-10 flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-[#172B3A]">
                            {cand.componentName}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-[#2457E6]">
                            {cand.partNumber || 'No part code returned'}
                          </div>
                        </div>
                        {typeof cand.confidence === 'number' && (
                          <div className="text-right font-mono text-xs text-[#172B3A] shrink-0">
                            {Math.round(cand.confidence * 100)}%
                            <div className="text-[10px] font-sans text-[#64748B]">
                              returned confidence
                            </div>
                          </div>
                        )}
                      </div>

                      {specEntries.length > 0 && (
                        <div className="relative z-10 mt-3 pt-2.5 border-t border-[#E2E8F0]/80 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                          {specEntries.map(([k, v], sIdx) => (
                            <motion.div
                              key={k}
                              initial={{ opacity: 0, x: -6 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{
                                duration: 0.24,
                                delay: idx * 0.06 + sIdx * 0.04,
                                ease: EASE_OUT_EXPO,
                              }}
                              className="flex justify-between gap-2"
                            >
                              <span className="text-[#64748B] truncate">{k}</span>
                              <span className="font-mono text-[#172B3A] font-medium">
                                {String(v)}
                              </span>
                            </motion.div>
                          ))}
                        </div>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Clarification Questions — smooth expand */}
          <AnimatePresence>
            {questions.length > 0 && (
              <motion.form
                initial={{ opacity: 0, height: 0, y: 8 }}
                animate={{ opacity: 1, height: 'auto', y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
                onSubmit={handleSubmitClarifications}
                className="bg-white border border-[#E2E8F0] rounded-2xl p-6 shadow-xs space-y-4 overflow-hidden"
              >
                <div>
                  <h3 className="font-display text-base font-bold text-[#172B3A]">
                    Engineering Clarification Questions
                  </h3>
                  <p className="mt-1 text-xs text-[#64748B]">
                    Confirm critical tolerances and environmental conditions requested by the
                    service.
                  </p>
                </div>

                <div className="space-y-4">
                  {questions.map((q: any, idx: number) => (
                    <motion.div
                      key={q.id || idx}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: idx * 0.06,
                        ease: EASE_OUT_EXPO,
                      }}
                    >
                      <label
                        htmlFor={`clarify-${q.id || idx}`}
                        className="block text-sm font-medium text-[#172B3A] mb-1.5"
                      >
                        {idx + 1}. {q.question}
                      </label>
                      <input
                        id={`clarify-${q.id || idx}`}
                        type="text"
                        value={answers[q.id] ?? q.answer ?? ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Enter engineering verification answer…"
                        className="w-full px-3.5 py-2 text-sm border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg outline-none transition-colors"
                      />
                    </motion.div>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={clarifying}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#172B3A] bg-[#F7F7F2] hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg cursor-pointer"
                >
                  {clarifying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Submit Clarification Answers</span>
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Human Engineering Confirmation */}
          <motion.div
            layout
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            className={`bg-white border rounded-2xl p-6 shadow-xs flex flex-wrap items-center justify-between gap-4 transition-colors ${
              isConfirmed ? 'border-[#168A68]/40' : 'border-[#E2E8F0]'
            }`}
          >
            <div>
              <div className="text-sm font-semibold text-[#172B3A] inline-flex items-center gap-2">
                {isConfirmed && (
                  <motion.span
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#168A68]" />
                  </motion.span>
                )}
                <span>
                  {isConfirmed
                    ? 'Technical specifications confirmed'
                    : 'Human engineering confirmation'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Lock the verified component specification to unlock regional supplier discovery.
              </p>
            </div>

            <button
              type="button"
              onClick={handleConfirmSpecs}
              disabled={confirming}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#168A68] hover:bg-[#127356] disabled:opacity-60 rounded-lg shadow-xs cursor-pointer whitespace-nowrap"
            >
              {confirming ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {isConfirmed ? 'Continue to Supplier Discovery' : 'Confirm Specs & Match'}
              </span>
            </button>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}
