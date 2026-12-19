import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Cpu, Loader2, Trash2, Upload } from 'lucide-react';
import {
  createEmergencyRequest,
  identifyEmergencyRequest,
} from '../../api/emergencyRequestApi.js';
import { Button } from '../../components/ui/button.jsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Input } from '../../components/ui/input.jsx';
import { Label } from '../../components/ui/label.jsx';
import { Select } from '../../components/ui/select.jsx';
import { Textarea } from '../../components/ui/textarea.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  DEFAULT_HINGNA_COORDINATES,
  IMAGE_PURPOSES,
  INVENTORY_CATEGORIES,
  URGENCY_LEVELS,
} from '../../lib/constants.js';
import { getFieldErrors } from '../../lib/utils.js';

export function NewEmergencyRequestPage() {
  const { organization } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const defaultLng =
    organization?.location?.coordinates?.[0] ?? DEFAULT_HINGNA_COORDINATES.longitude;
  const defaultLat =
    organization?.location?.coordinates?.[1] ?? DEFAULT_HINGNA_COORDINATES.latitude;

  const [form, setForm] = useState({
    breakdownDescription: '',
    machineName: '',
    machineModel: '',
    urgency: 'critical',
    hourlyDowntimeCost: '',
    componentName: '',
    partNumber: '',
    manufacturer: '',
    category: '',
    quantity: '1',
    specificationsText: '',
    longitude: String(defaultLng),
    latitude: String(defaultLat),
    maximumDistanceKm: '50',
  });

  const [images, setImages] = useState([]); // [{ file, previewUrl, purpose }]
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    return () => {
      images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleFileAdd = (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = '';
    if (!selected.length) return;

    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const remainingSlots = Math.max(0, 5 - images.length);
    const additions = [];

    for (const file of selected.slice(0, remainingSlots)) {
      if (!validTypes.includes(file.type)) {
        toast({
          variant: 'warning',
          title: 'Unsupported file type',
          description: `${file.name} was skipped. Only JPEG, PNG, and WEBP images are supported.`,
        });
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast({
          variant: 'warning',
          title: 'File too large',
          description: `${file.name} exceeds the 5 MB limit.`,
        });
        continue;
      }
      additions.push({
        file,
        previewUrl: URL.createObjectURL(file),
        purpose: 'component',
      });
    }

    if (additions.length > 0) {
      setImages((prev) => [...prev, ...additions]);
    }
  };

  const handleRemoveImage = (index) => {
    setImages((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSubmit = async (event, runIdentifyAfter = true) => {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const nextErrors = {};
    if (form.breakdownDescription.trim().length < 10) {
      nextErrors.breakdownDescription = 'Describe the breakdown in at least 10 characters.';
    }
    const qty = Number(form.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      nextErrors.quantity = 'Quantity must be at least 1.';
    }

    let specs = {};
    if (form.specificationsText.trim()) {
      try {
        const parsed = JSON.parse(form.specificationsText.trim());
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          nextErrors.specificationsText = 'Specifications must be a JSON object.';
        } else {
          specs = parsed;
        }
      } catch {
        nextErrors.specificationsText = 'Invalid JSON format.';
      }
    }

    const lng = Number(form.longitude);
    const lat = Number(form.latitude);
    if (Number.isNaN(lng) || lng < -180 || lng > 180) nextErrors.longitude = 'Invalid longitude';
    if (Number.isNaN(lat) || lat < -90 || lat > 90) nextErrors.latitude = 'Invalid latitude';

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    const payload = {
      breakdownDescription: form.breakdownDescription.trim(),
      machineName: form.machineName.trim(),
      machineModel: form.machineModel.trim(),
      urgency: form.urgency,
      quantity: qty,
      maximumDistanceKm: Number(form.maximumDistanceKm) || 50,
      location: { type: 'Point', coordinates: [lng, lat] },
      status: 'submitted',
    };

    if (form.componentName.trim()) payload.componentName = form.componentName.trim();
    if (form.partNumber.trim()) payload.partNumber = form.partNumber.trim();
    if (form.manufacturer.trim()) payload.manufacturer = form.manufacturer.trim();
    if (form.category) payload.category = form.category;
    if (Object.keys(specs).length > 0) payload.specifications = specs;
    if (form.hourlyDowntimeCost.trim() !== '') {
      payload.hourlyDowntimeCost = Number(form.hourlyDowntimeCost);
    }

    setSubmitting(true);
    try {
      const created = await createEmergencyRequest(
        payload,
        images.map((i) => i.file),
        images.map((i) => i.purpose)
      );

      if (runIdentifyAfter) {
        try {
          const identified = await identifyEmergencyRequest(created._id);
          toast({
            variant: identified.identificationSource === 'RULE_BASED' ? 'warning' : 'success',
            title:
              identified.identificationSource === 'RULE_BASED'
                ? 'Request created (fallback extraction used)'
                : 'Request created & identified',
            description:
              identified.identificationSource === 'RULE_BASED'
                ? 'AI provider unavailable. Please verify extracted details before confirming.'
                : 'Review the extracted part details and confirm requirements.',
          });
        } catch {
          toast({
            variant: 'warning',
            title: 'Request created',
            description: 'Automatic identification could not run. You can trigger it from the request page.',
          });
        }
      } else {
        toast({
          variant: 'success',
          title: 'Emergency request submitted',
          description: `Request ${created.requestId} has been logged.`,
        });
      }

      navigate(`/emergency-requests/${created._id}`, { replace: true });
    } catch (err) {
      setError(err);
      setFieldErrors(getFieldErrors(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          to="/emergency-requests"
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Emergency Requests
        </Link>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Report Emergency Breakdown
        </h1>
        <p className="mt-0.5 text-xs text-slate-500">
          Log the incident details and attach component photos. After submission, review and verify extracted specifications before matching nearby suppliers.
        </p>
      </div>

      {error && (
        <ErrorBanner
          title="Could not create emergency request"
          message={error.message}
          details={error.details}
        />
      )}

      <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-5" noValidate>
        {/* Section 1: Breakdown Incident */}
        <Card>
          <CardHeader>
            <CardTitle>1. Breakdown Incident Details</CardTitle>
            <CardDescription>
              Describe what failed, which machine stopped, and the operational urgency.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="er-desc" required>
                Breakdown description
              </Label>
              <Textarea
                id="er-desc"
                name="breakdownDescription"
                rows={3}
                placeholder="e.g., Our CNC machining center VMC-850 stopped because the main spindle bearing seized. We need an urgent replacement SKF 6205-2RS1 bearing."
                value={form.breakdownDescription}
                onChange={handleChange}
                error={fieldErrors.breakdownDescription}
              />
              {fieldErrors.breakdownDescription && (
                <p className="text-xs text-red-700">{fieldErrors.breakdownDescription}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="er-machine">Machine name</Label>
                <Input
                  id="er-machine"
                  name="machineName"
                  placeholder="e.g., VMC-850"
                  value={form.machineName}
                  onChange={handleChange}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="er-model">Machine model</Label>
                <Input
                  id="er-model"
                  name="machineModel"
                  placeholder="Optional"
                  value={form.machineModel}
                  onChange={handleChange}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="er-urgency" required>
                  Urgency
                </Label>
                <Select
                  id="er-urgency"
                  name="urgency"
                  value={form.urgency}
                  onChange={handleChange}
                >
                  {URGENCY_LEVELS.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="er-cost">Est. downtime cost (INR/hr)</Label>
                <Input
                  id="er-cost"
                  name="hourlyDowntimeCost"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="e.g., 18000"
                  value={form.hourlyDowntimeCost}
                  onChange={handleChange}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Section 2: Required Component */}
        <Card>
          <CardHeader>
            <CardTitle>2. Required Component (Known Information)</CardTitle>
            <CardDescription>
              Leave fields blank if unsure—AI identification will extract what it can and ask for missing details.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
              <Label htmlFor="er-comp">Component name</Label>
              <Input
                id="er-comp"
                name="componentName"
                placeholder="e.g., Deep groove ball bearing"
                value={form.componentName}
                onChange={handleChange}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="er-qty" required>
                Required quantity
              </Label>
              <Input
                id="er-qty"
                name="quantity"
                type="number"
                min="1"
                step="1"
                value={form.quantity}
                onChange={handleChange}
                error={fieldErrors.quantity}
              />
              {fieldErrors.quantity && <p className="text-xs text-red-700">{fieldErrors.quantity}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="er-cat">Category</Label>
              <Select
                id="er-cat"
                name="category"
                value={form.category}
                onChange={handleChange}
              >
                <option value="">Auto-detect / Unspecified</option>
                {INVENTORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="er-mfg">Manufacturer</Label>
              <Input
                id="er-mfg"
                name="manufacturer"
                placeholder="e.g., SKF"
                value={form.manufacturer}
                onChange={handleChange}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="er-pn">Part number</Label>
              <Input
                id="er-pn"
                name="partNumber"
                placeholder="e.g., 6205-2RS1"
                value={form.partNumber}
                onChange={handleChange}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
              <Label htmlFor="er-specs">Known specifications (optional JSON)</Label>
              <Textarea
                id="er-specs"
                name="specificationsText"
                rows={2}
                className="font-mono text-xs"
                placeholder='{"inner_diameter": "25mm", "outer_diameter": "52mm"}'
                value={form.specificationsText}
                onChange={handleChange}
                error={fieldErrors.specificationsText}
              />
              {fieldErrors.specificationsText && (
                <p className="text-xs text-red-700">{fieldErrors.specificationsText}</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Section 3: Location */}
        <Card>
          <CardHeader>
            <CardTitle>3. Facility Location &amp; Search Radius</CardTitle>
            <CardDescription>
              Used to calculate approximate geographic distance to nearby suppliers.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="er-lng" required>
                Longitude
              </Label>
              <Input
                id="er-lng"
                name="longitude"
                type="number"
                step="any"
                value={form.longitude}
                onChange={handleChange}
                error={fieldErrors.longitude}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="er-lat" required>
                Latitude
              </Label>
              <Input
                id="er-lat"
                name="latitude"
                type="number"
                step="any"
                value={form.latitude}
                onChange={handleChange}
                error={fieldErrors.latitude}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="er-radius">Max search radius (km)</Label>
              <Input
                id="er-radius"
                name="maximumDistanceKm"
                type="number"
                min="1"
                max="500"
                value={form.maximumDistanceKm}
                onChange={handleChange}
              />
            </div>
          </CardContent>
        </Card>

        {/* Section 4: Component Image Upload */}
        <Card>
          <CardHeader>
            <CardTitle>4. Component Images (Optional)</CardTitle>
            <CardDescription>
              Attach up to 5 photos (JPEG, PNG, or WEBP, max 5 MB each) of the failed part, stamped markings, or nameplate.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <label
                htmlFor="er-images-input"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Attach Image(s)
              </label>
              <input
                id="er-images-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                onChange={handleFileAdd}
              />
              <span className="text-xs text-slate-500">{images.length} / 5 attached</span>
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {images.map((img, idx) => (
                  <div
                    key={img.previewUrl}
                    className="rounded-md border border-slate-200 bg-white overflow-hidden"
                  >
                    <img
                      src={img.previewUrl}
                      alt={img.file.name}
                      className="h-32 w-full object-cover"
                    />
                    <div className="p-2 space-y-2 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] font-medium text-slate-700">
                          {img.file.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(idx)}
                          aria-label={`Remove ${img.file.name}`}
                          className="text-red-600 hover:text-red-800 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <Select
                        aria-label={`Purpose for ${img.file.name}`}
                        className="h-7 text-[11px]"
                        value={img.purpose}
                        onChange={(e) => {
                          const val = e.target.value;
                          setImages((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, purpose: val } : item))
                          );
                        }}
                      >
                        {IMAGE_PURPOSES.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end border-t border-slate-200 pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={(e) => handleSubmit(e, false)}
          >
            Submit Without AI Identification
          </Button>
          <Button type="submit" size="sm" disabled={submitting}>
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {submitting ? 'Submitting...' : 'Submit & Run AI Identification'}
          </Button>
        </div>
      </form>
    </div>
  );
}
