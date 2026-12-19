import { useState, type DragEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { createEmergencyRequest } from '../api/emergencyRequestApi';
import { formatApiError } from '../api/client';
import { ErrorBanner } from '../components/common/UiFeedback';
import { EASE_OUT_EXPO, StaggerContainer, StaggerItem } from '../components/motion/MotionPrimitives';

interface ImageDraft {
  id: string;
  file: File;
  previewUrl: string;
  purpose: string;
}

const IMAGE_PURPOSES = [
  { value: 'component', label: 'Failed Component' },
  { value: 'nameplate', label: 'Nameplate / Markings' },
  { value: 'marking', label: 'Engraved Part Marking' },
  { value: 'context', label: 'Machinery Context' },
];

const BACKEND_CATEGORIES = ['Bearing', 'Motor', 'Sensor', 'Belt', 'Valve', 'Switch', 'Other'];

const STEPS = [
  { id: 1, title: 'Component & Machinery' },
  { id: 2, title: 'Specifications & Urgency' },
  { id: 3, title: 'Inspection Imagery' },
];

export function NewEmergencyRequestPage() {
  const prefersReduced = useReducedMotion();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [stepDir, setStepDir] = useState(1);

  const [componentName, setComponentName] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [category, setCategory] = useState('Bearing');
  const [machineryDetails, setMachineryDetails] = useState('');
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState<'critical' | 'high' | 'medium' | 'low'>('critical');
  const [quantity, setQuantity] = useState(1);
  const [hourlyDowntimeCost, setHourlyDowntimeCost] = useState('');
  const [maximumDistanceKm, setMaximumDistanceKm] = useState('50');
  const [specRows, setSpecRows] = useState<Array<{ key: string; value: string }>>([
    { key: 'boreDiameter', value: '' },
    { key: 'outerDiameter', value: '' },
  ]);

  const [images, setImages] = useState<ImageDraft[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const accepted = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (accepted.length === 0) {
      setError('Please upload image files (JPG, PNG, or WebP).');
      return;
    }
    setError(null);
    const next: ImageDraft[] = accepted.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      purpose: 'component',
    }));
    setImages((prev) => [...prev, ...next].slice(0, 5));
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    addFiles(e.dataTransfer.files);
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const validateStep = (targetStep: number): boolean => {
    setError(null);
    if (targetStep === 1) {
      if (description.trim().length < 10) {
        setError('Please enter at least 10 characters describing the breakdown so AI and engineers can evaluate it.');
        return false;
      }
      if (!machineryDetails.trim()) {
        setError('Specify the affected machinery or production line.');
        return false;
      }
    }
    if (targetStep === 2) {
      if (quantity < 1) {
        setError('Quantity must be at least 1.');
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (!validateStep(step)) return;
    setStepDir(1);
    setStep((s) => Math.min(3, s + 1));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validateStep(1) || !validateStep(2)) return;

    setSubmitting(true);
    setError(null);
    setUploadPct(0);

    const technicalSpecifications: Record<string, string> = {};
    specRows.forEach((row) => {
      if (row.key.trim() && row.value.trim()) {
        technicalSpecifications[row.key.trim()] = row.value.trim();
      }
    });

    try {
      let payload: Record<string, any> | FormData;

      if (images.length > 0) {
        const fd = new FormData();
        if (componentName.trim()) fd.append('componentName', componentName.trim());
        if (partNumber.trim()) fd.append('partNumber', partNumber.trim());
        if (manufacturer.trim()) fd.append('manufacturer', manufacturer.trim());
        fd.append('category', category);
        fd.append('machineName', machineryDetails.trim());
        fd.append('breakdownDescription', description.trim());
        fd.append('urgency', urgency);
        fd.append('quantity', String(quantity));
        if (maximumDistanceKm.trim()) fd.append('maximumDistanceKm', maximumDistanceKm.trim());
        if (hourlyDowntimeCost.trim()) fd.append('hourlyDowntimeCost', hourlyDowntimeCost.trim());
        if (Object.keys(technicalSpecifications).length > 0) {
          fd.append('specifications', JSON.stringify(technicalSpecifications));
        }
        images.forEach((img) => {
          fd.append('images', img.file);
          fd.append('imagePurposes', img.purpose);
        });
        payload = fd;
      } else {
        payload = {
          componentName: componentName.trim() || undefined,
          partNumber: partNumber.trim() || undefined,
          manufacturer: manufacturer.trim() || undefined,
          category,
          machineName: machineryDetails.trim(),
          breakdownDescription: description.trim(),
          urgency,
          quantity,
          maximumDistanceKm: maximumDistanceKm.trim() ? Number(maximumDistanceKm) : 50,
          hourlyDowntimeCost: hourlyDowntimeCost.trim() ? Number(hourlyDowntimeCost) : null,
          specifications: technicalSpecifications,
        };
      }

      const created = await createEmergencyRequest(payload, (pct) => setUploadPct(pct));
      const newId = created?._id || created?.id;
      navigate(newId ? `/emergency-requests/${newId}` : '/emergency-requests', { replace: true });
    } catch (err) {
      setError(formatApiError(err, 'Failed to submit emergency request.').message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StaggerContainer className="max-w-3xl mx-auto space-y-6">
      <StaggerItem className="flex items-center justify-between gap-4">
        <div>
          <Link
            to="/emergency-requests"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172B3A] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Emergency Requests</span>
          </Link>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[#172B3A]">
            New Emergency Request
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Log a failed industrial component to launch AI identification and regional matching.
          </p>
        </div>
      </StaggerItem>

      {/* Animated Guided Step Progress */}
      <StaggerItem className="bg-white border border-[#E2E8F0] rounded-xl p-5 shadow-xs">
        <div className="grid grid-cols-3 gap-4">
          {STEPS.map((s) => {
            const done = step > s.id;
            const current = step === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  if (s.id < step) {
                    setStepDir(-1);
                    setStep(s.id);
                  }
                }}
                className="text-left group cursor-pointer"
              >
                <div className="h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden mb-2.5">
                  <motion.div
                    initial={false}
                    animate={{ width: done || current ? '100%' : '0%' }}
                    transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
                    className={`h-full ${done ? 'bg-[#168A68]' : 'bg-[#2457E6]'}`}
                  />
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <span
                    className={`font-mono ${
                      done ? 'text-[#168A68]' : current ? 'text-[#2457E6]' : 'text-[#64748B]'
                    }`}
                  >
                    {done ? <Check className="w-3.5 h-3.5 inline" /> : `0${s.id}`}
                  </span>
                  <span className={current || done ? 'text-[#172B3A]' : 'text-[#64748B]'}>
                    {s.title}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </StaggerItem>

      {error && <ErrorBanner title="Validation or submission issue" message={error} />}

      <StaggerItem>
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 shadow-xs space-y-6 overflow-hidden"
      >
        <AnimatePresence mode="wait" initial={false}>
        {step === 1 && (
          <motion.div
            key="step-1"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: stepDir * 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: stepDir * -14 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="er-comp-name" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                  Component Name
                </label>
                <input
                  id="er-comp-name"
                  type="text"
                  value={componentName}
                  onChange={(e) => setComponentName(e.target.value)}
                  placeholder="e.g., Deep-Groove Spindle Bearing"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg outline-none"
                />
              </div>

              <div>
                <label htmlFor="er-part-num" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                  Part Number / Marking <span className="font-normal text-[#64748B]">(if legible)</span>
                </label>
                <input
                  id="er-part-num"
                  type="text"
                  value={partNumber}
                  onChange={(e) => setPartNumber(e.target.value)}
                  placeholder="e.g., SKF-6314-2Z/C3"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="er-category" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                  Component Category
                </label>
                <select
                  id="er-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg outline-none"
                >
                  {BACKEND_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="er-machinery" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                  Machinery & Line Details <span className="text-[#E76F51]">*</span>
                </label>
                <input
                  id="er-machinery"
                  type="text"
                  required
                  value={machineryDetails}
                  onChange={(e) => setMachineryDetails(e.target.value)}
                  placeholder="e.g., Forging Press Line 04 · Main Spindle"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="er-desc" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                Failure Symptoms & Operational Context <span className="text-[#E76F51]">*</span>
              </label>
              <textarea
                id="er-desc"
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe visible wear, operating temperature/pressure, or failure mode so engineers and AI vision can validate compatibility."
                className="w-full px-3.5 py-2.5 text-sm border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg outline-none resize-y"
              />
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="step-2"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: stepDir * 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: stepDir * -14 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            className="space-y-6"
          >
            <div>
              <div className="text-sm font-medium text-[#172B3A] mb-2">Urgency Level</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    { id: 'critical', title: 'Critical', desc: 'Production line completely halted' },
                    { id: 'high', title: 'High', desc: 'Degraded throughput or secondary backup' },
                    { id: 'medium', title: 'Medium', desc: 'Priority maintenance within 24h' },
                    { id: 'low', title: 'Low', desc: 'Planned preventive replacement' },
                  ] as const
                ).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setUrgency(u.id)}
                    className={`p-3.5 text-left rounded-xl border transition-colors cursor-pointer ${
                      urgency === u.id
                        ? u.id === 'critical'
                          ? 'border-[#E76F51] bg-[#E76F51]/6'
                          : 'border-[#2457E6] bg-[#E8ECFC]/55'
                        : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <div
                      className={`text-sm font-semibold ${
                        u.id === 'critical' && urgency === u.id ? 'text-[#E76F51]' : 'text-[#172B3A]'
                      }`}
                    >
                      {u.title}
                    </div>
                    <div className="text-xs text-[#64748B] mt-0.5">{u.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="max-w-[180px]">
              <label htmlFor="er-qty" className="block text-sm font-medium text-[#172B3A] mb-1.5">
                Quantity Required
              </label>
              <input
                id="er-qty"
                type="number"
                min={1}
                max={999}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#E2E8F0] focus:border-[#2457E6] rounded-lg outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-[#172B3A]">
                  Known Technical Specifications
                </span>
                <button
                  type="button"
                  onClick={() => setSpecRows((prev) => [...prev, { key: '', value: '' }])}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2457E6] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add dimension / parameter
                </button>
              </div>
              <div className="space-y-2.5">
                {specRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2.5 items-center">
                    <input
                      type="text"
                      value={row.key}
                      onChange={(e) =>
                        setSpecRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r))
                        )
                      }
                      placeholder="Parameter (e.g., boreDiameter)"
                      className="col-span-5 px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-lg outline-none focus:border-[#2457E6]"
                    />
                    <input
                      type="text"
                      value={row.value}
                      onChange={(e) =>
                        setSpecRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                        )
                      }
                      placeholder="Value (e.g., 70 mm)"
                      className="col-span-6 px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-lg outline-none focus:border-[#2457E6]"
                    />
                    <button
                      type="button"
                      onClick={() => setSpecRows((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove specification row"
                      className="col-span-1 p-2 text-[#64748B] hover:text-[#E76F51] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div
            key="step-3"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: stepDir * 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: stepDir * -14 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            className="space-y-5"
          >
            <div>
              <h2 className="font-display text-base font-bold text-[#172B3A]">
                Upload Component Inspection Images
              </h2>
              <p className="mt-1 text-xs text-[#64748B]">
                Clear photographs of the failed assembly, stamped markings, or caliper measurements
                improve AI identification accuracy.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
                dragActive
                  ? 'border-[#2457E6] bg-[#E8ECFC]/40'
                  : 'border-[#CBD5E1] bg-[#F7F7F2]/60 hover:border-[#94A3B8]'
              }`}
            >
              <Upload className="w-6 h-6 text-[#2457E6] mx-auto" />
              <p className="mt-2.5 text-sm font-medium text-[#172B3A]">
                Drag and drop inspection photos here
              </p>
              <p className="mt-1 text-xs text-[#64748B]">Up to 6 images · JPG, PNG, or WebP</p>
              <label className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#2457E6] bg-white border border-[#E2E8F0] hover:border-[#2457E6] rounded-lg cursor-pointer transition-colors">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Browse Files</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => addFiles(e.target.files)}
                />
              </label>
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {images.map((img) => (
                  <div
                    key={img.id}
                    className="border border-[#E2E8F0] rounded-xl overflow-hidden bg-white"
                  >
                    <div className="relative h-40 bg-[#F7F7F2]">
                      <img
                        src={img.previewUrl}
                        alt={img.file.name}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeImage(img.id)}
                        aria-label="Remove image"
                        className="absolute top-2 right-2 p-1.5 bg-white/95 text-[#E76F51] rounded-lg border border-[#E2E8F0] hover:bg-white cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="p-3 space-y-2">
                      <div className="text-xs font-mono text-[#172B3A] truncate">
                        {img.file.name}
                      </div>
                      <select
                        aria-label="Image purpose"
                        value={img.purpose}
                        onChange={(e) =>
                          setImages((prev) =>
                            prev.map((i) =>
                              i.id === img.id ? { ...i, purpose: e.target.value } : i
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg outline-none"
                      >
                        {IMAGE_PURPOSES.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {submitting && uploadPct > 0 && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-mono text-[#64748B]">
                  <span>Uploading inspection package</span>
                  <span>{uploadPct}%</span>
                </div>
                <div className="h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#2457E6] transition-all duration-200"
                    style={{ width: `${uploadPct}%` }}
                  />
                </div>
              </div>
            )}
          </motion.div>
        )}
        </AnimatePresence>

        {/* Footer Controls */}
        <div className="pt-5 border-t border-[#E2E8F0] flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                setStepDir(-1);
                setStep((s) => s - 1);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#64748B] hover:text-[#172B3A] bg-[#F7F7F2] border border-[#E2E8F0] rounded-lg transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>
          ) : (
            <span />
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg transition-colors cursor-pointer"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2457E6] hover:bg-[#1D47C2] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting…</span>
                </>
              ) : (
                <>
                  <span>Submit Emergency Request</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          )}
        </div>
      </form>
      </StaggerItem>
    </StaggerContainer>
  );
}
