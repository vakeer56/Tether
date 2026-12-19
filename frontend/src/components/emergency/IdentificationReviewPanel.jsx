import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HelpCircle,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import {
  clarifyEmergencyRequest,
  confirmEmergencyRequest,
  identifyEmergencyRequest,
} from '../../api/emergencyRequestApi.js';
import { INVENTORY_CATEGORIES } from '../../lib/constants.js';
import { AuthRequestImage } from './AuthRequestImage.jsx';
import { Badge } from '../ui/badge.jsx';
import { Button } from '../ui/button.jsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.jsx';
import { ErrorBanner } from '../ui/error-banner.jsx';
import { Input } from '../ui/input.jsx';
import { Label } from '../ui/label.jsx';
import { Select } from '../ui/select.jsx';
import { Textarea } from '../ui/textarea.jsx';

export function IdentificationReviewPanel({ requestDoc, onUpdated, toast }) {
  const [identifying, setIdentifying] = useState(false);
  const [clarifying, setClarifying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);

  const [answers, setAnswers] = useState({});
  const [reviewForm, setReviewForm] = useState({
    componentName: '',
    category: 'Bearing',
    manufacturer: '',
    partNumber: '',
    quantity: '1',
    specificationsText: '{}',
    notes: '',
  });

  useEffect(() => {
    if (!requestDoc) return;
    const base =
      requestDoc.confirmedRequirements ||
      requestDoc.userCorrectedRequirements ||
      requestDoc.extractedRequirements ||
      {};

    setReviewForm({
      componentName: requestDoc.componentName || base.componentName || base.part_name || '',
      category: requestDoc.category || base.category || 'Bearing',
      manufacturer: requestDoc.manufacturer || base.manufacturer || '',
      partNumber: requestDoc.partNumber || base.partNumber || base.part_number || '',
      quantity: String(requestDoc.quantity ?? base.quantity ?? 1),
      specificationsText: JSON.stringify(
        requestDoc.specifications && Object.keys(requestDoc.specifications).length > 0
          ? requestDoc.specifications
          : base.specifications || {},
        null,
        2
      ),
      notes: '',
    });
  }, [requestDoc]);

  const source = requestDoc.identificationSource;
  const confidence = requestDoc.identificationConfidence;
  const isFallback = source === 'RULE_BASED';
  const isLowConfidence = typeof confidence === 'number' && confidence < 0.75;
  const isCancelled = requestDoc.status === 'cancelled';
  const isConfirmed = requestDoc.status === 'confirmed';

  const pendingQuestions = (requestDoc.clarificationQuestions || []).filter(
    (q) => q.status === 'pending'
  );
  const answeredQuestions = (requestDoc.clarificationQuestions || []).filter(
    (q) => q.status === 'answered'
  );
  const extracted = requestDoc.extractedRequirements;
  const missingInfo = requestDoc.missingInformation || [];

  const handleRunIdentify = async () => {
    setError(null);
    setIdentifying(true);
    try {
      const updated = await identifyEmergencyRequest(requestDoc._id);
      onUpdated?.(updated);
      toast?.({
        variant: updated.identificationSource === 'RULE_BASED' ? 'warning' : 'success',
        title:
          updated.identificationSource === 'RULE_BASED'
            ? 'Fallback extraction completed'
            : 'AI identification completed',
        description:
          updated.identificationSource === 'RULE_BASED'
            ? 'AI provider was unavailable; rule-based fallback was used. Please review carefully.'
            : 'Review the extracted details and answer any clarification questions below.',
      });
    } catch (err) {
      setError(err);
    } finally {
      setIdentifying(false);
    }
  };

  const handleSubmitClarification = async (event) => {
    event.preventDefault();
    setError(null);

    const payloadAnswers = pendingQuestions
      .map((q) => ({
        questionId: q.questionId,
        field: q.field,
        answer: (answers[q.questionId] || '').trim(),
      }))
      .filter((a) => a.answer.length > 0);

    if (payloadAnswers.length === 0) {
      setError({ message: 'Enter an answer for at least one clarification question.' });
      return;
    }

    setClarifying(true);
    try {
      const updated = await clarifyEmergencyRequest(requestDoc._id, payloadAnswers);
      setAnswers({});
      onUpdated?.(updated);
      toast?.({
        variant: 'success',
        title: 'Clarification submitted',
        description: 'Extracted component requirements have been updated.',
      });
    } catch (err) {
      setError(err);
    } finally {
      setClarifying(false);
    }
  };

  const handleConfirmRequirements = async (event) => {
    event.preventDefault();
    setError(null);

    let parsedSpecs = {};
    try {
      const raw = reviewForm.specificationsText.trim() || '{}';
      const parsed = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        setError({ message: 'Specifications must be a valid JSON object.' });
        return;
      }
      parsedSpecs = parsed;
    } catch {
      setError({ message: 'Specifications JSON is invalid.' });
      return;
    }

    const qty = Number(reviewForm.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      setError({ message: 'Quantity must be a positive integer.' });
      return;
    }

    setConfirming(true);
    try {
      const updated = await confirmEmergencyRequest(requestDoc._id, {
        componentName: reviewForm.componentName.trim() || undefined,
        category: reviewForm.category || undefined,
        manufacturer: reviewForm.manufacturer.trim() || null,
        partNumber: reviewForm.partNumber.trim() || null,
        quantity: qty,
        specifications: parsedSpecs,
        notes: reviewForm.notes.trim(),
      });
      onUpdated?.(updated);
      toast?.({
        variant: 'success',
        title: 'Requirements confirmed',
        description: 'Component requirements are verified and ready for supplier matching.',
      });
    } catch (err) {
      setError(err);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <ErrorBanner title="Action failed" message={error.message} details={error.details} />
      )}

      {/* Identification Source & Uncertainty Banner */}
      {isFallback && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Rule-Based Fallback Extraction Active — Not a Verified AI Identification
            </p>
            <p className="mt-0.5 text-amber-900">
              The external AI provider was unavailable or unconfigured when this request was analyzed. Preliminary fields were parsed deterministically from text only. Inspect the image and verify all specifications before confirming.
            </p>
          </div>
        </div>
      )}

      {!isFallback && isLowConfidence && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Low Identification Confidence ({Math.round(confidence * 100)}%)
            </p>
            <p className="mt-0.5">
              Answer the clarification questions or manually correct the specifications before confirming.
            </p>
          </div>
        </div>
      )}

      {/* Extraction Summary Card */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-slate-600" aria-hidden="true" />
              Component Identification
            </CardTitle>
            <CardDescription>
              Structured extraction from the breakdown description and uploaded component images.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {source && (
              <Badge
                variant={
                  source === 'AI_PROVIDER'
                    ? isLowConfidence
                      ? 'warning'
                      : 'success'
                    : source === 'RULE_BASED'
                      ? 'warning'
                      : 'secondary'
                }
              >
                {source === 'AI_PROVIDER'
                  ? 'AI Provider'
                  : source === 'RULE_BASED'
                    ? 'Rule-Based Fallback'
                    : 'Manual Entry'}
              </Badge>
            )}
            {!isCancelled && !isConfirmed && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleRunIdentify}
                disabled={identifying}
              >
                {identifying && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                {source ? 'Re-run Identification' : 'Run AI Identification'}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!extracted && !source ? (
            <p className="text-xs text-slate-500">
              Identification has not been run yet. Click <strong>Run AI Identification</strong> to extract structured spare-part attributes, or edit and confirm the requirements manually below.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 space-y-4 text-xs">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                  <div>
                    <dt className="text-slate-500">Identified Component</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {extracted?.componentName ||
                        extracted?.part_name ||
                        requestDoc.componentName ||
                        'Unknown'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Category</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {extracted?.category || requestDoc.category || 'Unspecified'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Manufacturer</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {extracted?.manufacturer || requestDoc.manufacturer || 'Not identified'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Suggested Part #</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                      {extracted?.partNumber ||
                        extracted?.part_number ||
                        requestDoc.partNumber ||
                        'Not identified'}
                    </dd>
                  </div>
                </dl>

                {/* Confidence meter */}
                {typeof confidence === 'number' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">
                        Extraction Confidence ({source === 'RULE_BASED' ? 'Heuristic estimate' : 'Model reported'})
                      </span>
                      <span className="font-semibold text-slate-900">
                        {Math.round(confidence * 100)}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full ${
                          source === 'RULE_BASED' || confidence < 0.75
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                        }`}
                        style={{ width: `${Math.round(confidence * 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Extracted specs */}
                <div>
                  <h4 className="font-semibold text-slate-700 mb-1.5">Extracted Specifications</h4>
                  {Object.keys(extracted?.specifications || {}).length === 0 ? (
                    <p className="text-slate-400">No technical specifications extracted yet.</p>
                  ) : (
                    <div className="rounded-md border border-slate-200 divide-y divide-slate-100">
                      {Object.entries(extracted.specifications).map(([key, val]) => (
                        <div key={key} className="flex items-center justify-between px-3 py-1.5 gap-3">
                          <span className="font-mono text-[11px] text-slate-500">{key}</span>
                          <span className="font-medium text-slate-900">
                            {val === null || val === undefined || val === '' ? 'Unknown' : String(val)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Missing information */}
                {missingInfo.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-700 mb-1.5">Missing Information</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {missingInfo.map((info, idx) => (
                        <Badge key={idx} variant="warning">
                          {info}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Uploaded images visible during review */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-700">
                  Uploaded Images ({requestDoc.images?.length || 0})
                </h4>
                {!requestDoc.images?.length ? (
                  <p className="rounded-md border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-[11px] text-slate-400">
                    No component images attached.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2">
                    {requestDoc.images.map((img) => (
                      <AuthRequestImage
                        key={img.imageId}
                        requestId={requestDoc._id}
                        image={img}
                        className="h-36 w-full"
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Clarification Questions */}
      {(pendingQuestions.length > 0 || answeredQuestions.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Clarification Questions
            </CardTitle>
            <CardDescription>
              Provide missing technical details to improve matching accuracy before confirmation.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {pendingQuestions.length > 0 && !isCancelled && (
              <form onSubmit={handleSubmitClarification} className="space-y-3">
                {pendingQuestions.map((q) => (
                  <div
                    key={q.questionId}
                    className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`clarify-${q.questionId}`} className="text-slate-900">
                        {q.question}
                      </Label>
                      <Badge variant={q.priority === 'high' ? 'danger' : 'warning'}>
                        {q.priority}
                      </Badge>
                    </div>
                    {q.reason && <p className="text-[11px] text-slate-500">{q.reason}</p>}
                    <Input
                      id={`clarify-${q.questionId}`}
                      placeholder={`Enter ${q.field || 'answer'}...`}
                      value={answers[q.questionId] || ''}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [q.questionId]: e.target.value }))
                      }
                    />
                  </div>
                ))}
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={clarifying}>
                    {clarifying && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    Submit Clarification Answers
                  </Button>
                </div>
              </form>
            )}

            {answeredQuestions.length > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Previously Answered
                </p>
                {answeredQuestions.map((q) => (
                  <div key={q.questionId} className="flex items-start justify-between gap-4 text-xs">
                    <span className="text-slate-600">{q.question}</span>
                    <span className="font-medium text-slate-900 text-right">{q.answer}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Human Review & Explicit Confirmation Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2
              className={`h-4 w-4 ${isConfirmed ? 'text-emerald-700' : 'text-slate-500'}`}
              aria-hidden="true"
            />
            {isConfirmed
              ? 'Confirmed Component Requirements'
              : 'Review & Confirm Requirements'}
          </CardTitle>
          <CardDescription>
            {isConfirmed
              ? 'These requirements were explicitly confirmed by a user and are locked for supplier matching.'
              : 'Verify or correct the extracted fields below before confirming. Matching requires human-confirmed requirements.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleConfirmRequirements} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="rev-comp-name" required>
                  Component name
                </Label>
                <Input
                  id="rev-comp-name"
                  value={reviewForm.componentName}
                  onChange={(e) =>
                    setReviewForm((prev) => ({ ...prev, componentName: e.target.value }))
                  }
                  disabled={isConfirmed || isCancelled || confirming}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rev-category" required>
                  Category
                </Label>
                <Select
                  id="rev-category"
                  value={reviewForm.category}
                  onChange={(e) =>
                    setReviewForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                  disabled={isConfirmed || isCancelled || confirming}
                >
                  {INVENTORY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rev-qty" required>
                  Required quantity
                </Label>
                <Input
                  id="rev-qty"
                  type="number"
                  min="1"
                  step="1"
                  value={reviewForm.quantity}
                  onChange={(e) =>
                    setReviewForm((prev) => ({ ...prev, quantity: e.target.value }))
                  }
                  disabled={isConfirmed || isCancelled || confirming}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rev-mfg">Manufacturer</Label>
                <Input
                  id="rev-mfg"
                  placeholder="Optional"
                  value={reviewForm.manufacturer}
                  onChange={(e) =>
                    setReviewForm((prev) => ({ ...prev, manufacturer: e.target.value }))
                  }
                  disabled={isConfirmed || isCancelled || confirming}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rev-pn">Part number</Label>
                <Input
                  id="rev-pn"
                  placeholder="Optional"
                  value={reviewForm.partNumber}
                  onChange={(e) =>
                    setReviewForm((prev) => ({ ...prev, partNumber: e.target.value }))
                  }
                  disabled={isConfirmed || isCancelled || confirming}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="rev-specs">Specifications (JSON object)</Label>
                <Textarea
                  id="rev-specs"
                  rows={3}
                  className="font-mono text-xs"
                  value={reviewForm.specificationsText}
                  onChange={(e) =>
                    setReviewForm((prev) => ({ ...prev, specificationsText: e.target.value }))
                  }
                  disabled={isConfirmed || isCancelled || confirming}
                />
              </div>

              {!isConfirmed && !isCancelled && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="rev-notes">Confirmation notes</Label>
                  <Input
                    id="rev-notes"
                    placeholder="Optional note verifying dimensions or markings"
                    value={reviewForm.notes}
                    onChange={(e) =>
                      setReviewForm((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    disabled={confirming}
                  />
                </div>
              )}
            </div>

            {!isConfirmed && !isCancelled && (
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <Button type="submit" size="sm" disabled={confirming}>
                  {confirming && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  Confirm Requirements
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
