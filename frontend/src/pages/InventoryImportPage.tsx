import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  UploadCloud,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import * as inventoryApi from '../api/inventoryApi';
import { formatApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ErrorBanner } from '../components/common/UiFeedback';
import {
  AnimatedTableRow,
  EASE_OUT_EXPO,
  StaggerContainer,
  StaggerItem,
} from '../components/motion/MotionPrimitives';

const SAMPLE_CSV = `partName,partNumber,manufacturer,category,quantity,minimumSafetyStock,price,condition
Deep Groove Ball Bearing 6205-2RS1,6205-2RS1,SKF,Bearing,6,2,850,new
4/3 Directional Spool Valve,4WE6D-6X,Bosch Rexroth,Valve,3,1,15600,new
Heavy Duty V-Belt B62,B62-HI-POWER-II,Gates,Belt,8,2,620,new
3-Phase Induction Motor 5.5kW,1LE7501-1CB23-4AA4,Siemens,Motor,2,1,28500,new
`;

export default function InventoryImportPage() {
  const prefersReduced = useReducedMotion();
  const { organization } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [result, setResult] = useState<any | null>(null);

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tether-inventory-template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const runPreview = async (file: File) => {
    setSelectedFile(file);
    setError(null);
    setResult(null);
    setPreview(null);
    setPreviewing(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (organization?._id) {
        fd.append('organizationId', organization._id);
      }
      const data = await inventoryApi.previewInventoryImport(fd);
      setPreview(data);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setPreviewing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) runPreview(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) runPreview(file);
  };

  const handleConfirm = async () => {
    const previewId = preview?.previewId || preview?.id;
    if (!previewId) return;
    setConfirming(true);
    setError(null);
    try {
      const confirmed = await inventoryApi.confirmInventoryImport({
        previewId,
        organizationId: organization?._id,
      });
      setResult(confirmed);
    } catch (err) {
      setError(formatApiError(err).message);
    } finally {
      setConfirming(false);
    }
  };

  const previewRows: any[] = preview?.rows || preview?.items || [];
  const validCount = preview?.validRows ?? previewRows.filter((r) => r.valid !== false && !(r.errors?.length > 0)).length;
  const invalidCount = preview?.invalidRows ?? previewRows.filter((r) => r.valid === false || r.errors?.length > 0).length;

  return (
    <StaggerContainer className="space-y-8 max-w-5xl">
      <StaggerItem>
        <Link
          to="/inventory"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#172B3A]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Inventory
        </Link>
        <div className="mt-3 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E2E8F0] pb-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#64748B]">
              Bulk Catalog Ingestion
            </p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#172B3A] tracking-tight">
              Import Inventory via CSV
            </h1>
            <p className="mt-1.5 text-sm text-[#64748B]">
              Upload a CSV export from your ERP or warehouse sheet. Every row is validated by the backend before committing stock changes.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadSample}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#172B3A] bg-white hover:bg-[#E8ECFC] border border-[#E2E8F0] rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4 text-[#2457E6]" />
            <span>Download Sample CSV</span>
          </button>
        </div>
      </StaggerItem>

      {error && <ErrorBanner title="Import Validation Error" message={error} />}

      {/* Dropzone */}
      <StaggerItem>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`bg-white border-2 border-dashed rounded-xl p-10 text-center transition-colors cursor-pointer ${
          dragging
            ? 'border-[#2457E6] bg-[#E8ECFC]/40'
            : 'border-[#E2E8F0] hover:border-[#2457E6]/60'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={handleFileChange}
          className="hidden"
        />
        <div className="mx-auto w-12 h-12 rounded-xl bg-[#F7F7F2] border border-[#E2E8F0] flex items-center justify-center text-[#2457E6]">
          <UploadCloud className="w-6 h-6" />
        </div>
        <h2 className="mt-4 font-display text-base font-semibold text-[#172B3A]">
          {previewing
            ? 'Validating CSV with backend…'
            : selectedFile
            ? selectedFile.name
            : 'Drop your inventory CSV here or click to browse'}
        </h2>
        <p className="mt-1.5 text-xs text-[#64748B]">
          Expected columns: <span className="font-mono">partNumber, name, quantityAvailable, category, minimumSafetyStock</span>
        </p>
      </div>
      </StaggerItem>

      {/* Confirmation result banner & Preview Table */}
      <AnimatePresence mode="wait">
        {result && (
          <motion.div
            key="import-result"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
            className="bg-white border border-[#168A68]/40 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#168A68] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-base font-semibold text-[#172B3A]">
                  CSV Import Committed
                </h3>
                <p className="mt-1 text-sm text-[#64748B]">
                  Successfully imported{' '}
                  <span className="font-mono font-semibold text-[#172B3A]">
                    {result.importedCount ?? result.insertedCount ?? validCount}
                  </span>{' '}
                  rows
                  {(result.skippedCount ?? 0) > 0 && (
                    <>
                      {' '}
                      ({result.skippedCount} invalid rows skipped)
                    </>
                  )}
                  .
                </p>
              </div>
            </div>
            <Link
              to="/inventory"
              className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#168A68] hover:bg-[#127356] rounded-lg transition-colors"
            >
              View Updated Inventory
            </Link>
          </motion.div>
        )}

        {preview && !result && (
          <motion.div
            key="import-preview"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
            className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden"
          >
            <div className="p-5 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="w-5 h-5 text-[#2457E6]" />
                <div>
                  <h3 className="font-display text-base font-semibold text-[#172B3A]">
                    Validation Preview · {preview.filename || selectedFile?.name}
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Preview ID: <span className="font-mono">{preview.previewId || preview.id}</span> ·{' '}
                    <span className="text-[#168A68] font-medium">{validCount} valid</span> ·{' '}
                    <span className={invalidCount > 0 ? 'text-[#E76F51] font-medium' : ''}>
                      {invalidCount} with errors
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={confirming || validCount === 0}
                className="px-4 py-2.5 text-sm font-medium text-white bg-[#2457E6] hover:bg-[#1D47C2] rounded-lg disabled:opacity-50 transition-colors cursor-pointer shrink-0"
              >
                {confirming ? 'Importing…' : `Confirm Import (${validCount} Valid Rows)`}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#F7F7F2]/80 border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="py-3 pl-5 pr-3">Row</th>
                    <th className="py-3 px-3">Part Number</th>
                    <th className="py-3 px-3">Component Name</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3 text-right">Qty</th>
                    <th className="py-3 px-3 text-right">Safety</th>
                    <th className="py-3 pl-3 pr-5">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {previewRows.map((row, idx) => {
                    const rowErrors: string[] = Array.isArray(row.errors) ? row.errors : [];
                    const isValid = row.valid !== false && rowErrors.length === 0;
                    return (
                      <AnimatedTableRow
                        key={row.rowNumber ?? idx}
                        index={idx}
                        className={isValid ? 'bg-white' : 'bg-[#E76F51]/5'}
                      >
                        <td className="py-3 pl-5 pr-3 font-mono text-xs text-[#64748B]">
                          {row.rowNumber ?? idx + 2}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-[#172B3A]">
                          {row.partNumber || '—'}
                        </td>
                        <td className="py-3 px-3 text-[#172B3A]">{row.name || '—'}</td>
                        <td className="py-3 px-3 text-xs text-[#64748B]">{row.category || '—'}</td>
                        <td className="py-3 px-3 text-right font-mono text-xs">
                          {row.quantityAvailable ?? '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-[#64748B]">
                          {row.minimumSafetyStock ?? '—'}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-xs">
                          {isValid ? (
                            <span className="inline-flex items-center gap-1 text-[#168A68] font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Valid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#E76F51] font-medium">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>{rowErrors.join('; ') || 'Invalid row data'}</span>
                            </span>
                          )}
                        </td>
                      </AnimatedTableRow>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </StaggerContainer>
  );
}
