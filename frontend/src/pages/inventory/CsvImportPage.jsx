import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from 'lucide-react';
import { confirmCsvImport, previewCsvImport } from '../../api/inventoryApi.js';
import { listOrganizations } from '../../api/organizationApi.js';
import { Badge } from '../../components/ui/badge.jsx';
import { Button } from '../../components/ui/button.jsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card.jsx';
import { ErrorBanner } from '../../components/ui/error-banner.jsx';
import { Label } from '../../components/ui/label.jsx';
import { Select } from '../../components/ui/select.jsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table.jsx';
import { useToast } from '../../components/ui/toast.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const SAMPLE_CSV = [
  'partName,partNumber,manufacturer,category,condition,quantity,unit,price,estimatedValue,availability,specifications',
  'SKF 6205-2RS1 Ball Bearing,6205-2RS1,SKF,Bearing,new,8,pcs,850,850,true,"{""inner_diameter"":""25mm"",""outer_diameter"":""52mm""}"',
  'Omron Inductive Proximity Sensor,E2B-M18KN16-WP-B1,Omron,Sensor,new,12,pcs,1150,1150,true,"{""thread"":""M18"",""output"":""PNP NO""}"',
].join('\n');

export function CsvImportPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [organizations, setOrganizations] = useState([]);
  const [selectedOrgId, setSelectedOrgId] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isAdmin) return;
    listOrganizations()
      .then((orgs) => {
        setOrganizations(orgs || []);
        if (orgs?.length) setSelectedOrgId(orgs[0]._id);
      })
      .catch(() => {});
  }, [isAdmin]);

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tether-inventory-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handlePreview = async (event) => {
    event.preventDefault();
    setError(null);
    setImportResult(null);

    if (!file) {
      setError({ message: 'Please select a CSV file to preview.' });
      return;
    }

    if (isAdmin && !selectedOrgId) {
      setError({ message: 'Please select the target organization.' });
      return;
    }

    setUploading(true);
    try {
      const data = await previewCsvImport(file, isAdmin ? selectedOrgId : undefined);
      setPreview(data);
      toast({
        variant: data.summary.invalidCount > 0 ? 'warning' : 'success',
        title: 'Preview ready',
        description: `${data.summary.validCount} valid, ${data.summary.invalidCount} invalid rows found.`,
      });
    } catch (err) {
      setError(err);
    } finally {
      setUploading(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview?.previewId) return;
    setError(null);
    setConfirming(true);
    try {
      const result = await confirmCsvImport(preview.previewId);
      setImportResult(result);
      setPreview(null);
      toast({
        variant: result.failedCount > 0 ? 'warning' : 'success',
        title: 'CSV import completed',
        description: `${result.importedCount} items imported, ${result.failedCount} failed.`,
      });
    } catch (err) {
      setError(err);
    } finally {
      setConfirming(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setPreview(null);
    setImportResult(null);
    setError(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            to="/inventory"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Inventory
          </Link>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            CSV Inventory Import
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Two-step import: upload and validate rows first, then confirm before saving to your catalog.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleDownloadSample}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download Template
        </Button>
      </div>

      {/* Step Indicator */}
      <div className="flex items-center gap-3 text-xs">
        <span
          className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium border ${
            !preview && !importResult
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-200'
          }`}
        >
          1. Upload &amp; Preview
        </span>
        <span className="text-slate-400">→</span>
        <span
          className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium border ${
            preview
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-200'
          }`}
        >
          2. Review &amp; Confirm Import
        </span>
      </div>

      {error && (
        <ErrorBanner title="CSV Import Error" message={error.message} details={error.details} />
      )}

      {/* Step 1: Upload Form */}
      {!preview && !importResult && (
        <Card>
          <CardHeader>
            <CardTitle>Step 1: Upload CSV File</CardTitle>
            <CardDescription>
              Maximum file size: 2 MB. Required columns: partName, category, quantity. Optional: partNumber, manufacturer, condition, unit, price, estimatedValue, availability, specifications (JSON).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePreview} className="space-y-4">
              {isAdmin && (
                <div className="space-y-1.5 max-w-sm">
                  <Label htmlFor="csv-org" required>
                    Target organization
                  </Label>
                  <Select
                    id="csv-org"
                    value={selectedOrgId}
                    onChange={(e) => setSelectedOrgId(e.target.value)}
                  >
                    <option value="">Select organization...</option>
                    {organizations.map((org) => (
                      <option key={org._id} value={org._id}>
                        {org.name} ({org.type})
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center">
                <FileSpreadsheet className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
                <div className="mt-3">
                  <label
                    htmlFor="csv-file-input"
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Choose CSV File
                  </label>
                  <input
                    id="csv-file-input"
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  {file ? (
                    <span className="font-medium text-slate-800">
                      Selected: {file.name} ({(file.size / 1024).toFixed(1)} KB)
                    </span>
                  ) : (
                    'No file selected. Nothing is saved until you confirm the preview.'
                  )}
                </p>
              </div>

              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={!file || uploading}>
                  {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  {uploading ? 'Validating...' : 'Upload & Preview'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Review & Confirm */}
      {preview && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-md border border-slate-200 bg-white px-5 py-4">
            <div>
              <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                Total Rows Parsed
              </span>
              <span className="text-2xl font-bold text-slate-900">
                {preview.summary.totalRows}
              </span>
            </div>
            <div>
              <span className="block text-[11px] uppercase tracking-wider text-emerald-700">
                Valid Rows (Ready to Import)
              </span>
              <span className="text-2xl font-bold text-emerald-700">
                {preview.summary.validCount}
              </span>
            </div>
            <div>
              <span className="block text-[11px] uppercase tracking-wider text-red-700">
                Invalid Rows (Will Be Skipped)
              </span>
              <span className="text-2xl font-bold text-red-700">
                {preview.summary.invalidCount}
              </span>
            </div>
          </div>

          {preview.invalidRows.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-800">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Row-Level Validation Errors ({preview.invalidRows.length})
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-20">Row #</TableHead>
                    <TableHead>Part Name / Raw Input</TableHead>
                    <TableHead>Validation Errors</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.invalidRows.map((row) => (
                    <TableRow key={row.rowNumber} className="bg-red-50/30">
                      <TableCell className="font-mono text-xs font-semibold text-red-800">
                        {row.rowNumber}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700 max-w-xs truncate">
                        {row.raw?.partName || row.raw?.part_name || JSON.stringify(row.raw)}
                      </TableCell>
                      <TableCell>
                        <ul className="space-y-0.5 text-xs text-red-800">
                          {row.errors.map((errItem, idx) => (
                            <li key={idx}>
                              <span className="font-mono font-medium">{errItem.field}:</span>{' '}
                              {errItem.message}
                            </li>
                          ))}
                        </ul>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </section>
          )}

          {preview.validRows.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Valid Rows Preview ({preview.validRows.length})
              </h2>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-20">Row #</TableHead>
                    <TableHead>Part Name</TableHead>
                    <TableHead>Part Number</TableHead>
                    <TableHead>Manufacturer</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead>Condition</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.validRows.map((row) => (
                    <TableRow key={row.rowNumber}>
                      <TableCell className="font-mono text-xs text-slate-500">
                        {row.rowNumber}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-slate-900">
                        {row.data.partName}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-slate-600">
                        {row.data.partNumber || '—'}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        {row.data.manufacturer || '—'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{row.data.category}</Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold text-slate-900">
                        {row.data.quantity} {row.data.unit}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">{row.data.condition}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </section>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-t border-slate-200 pt-4">
            <Button variant="outline" size="sm" onClick={handleReset} disabled={confirming}>
              Start Over
            </Button>
            <Button
              size="sm"
              onClick={handleConfirm}
              disabled={confirming || preview.validRows.length === 0}
            >
              {confirming && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              {confirming
                ? 'Importing...'
                : `Confirm & Import ${preview.validRows.length} Valid Row${preview.validRows.length === 1 ? '' : 's'}`}
            </Button>
          </div>
        </div>
      )}

      {/* Final Import Report */}
      {importResult && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emerald-800">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Import Complete
            </CardTitle>
            <CardDescription>
              {importResult.importedCount} item(s) saved to your catalog ·{' '}
              {importResult.failedCount} row(s) failed or skipped.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {importResult.errors?.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold mb-1">Skipped / Failed Rows ({importResult.errors.length})</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {importResult.errors.map((errRow, idx) => (
                    <li key={idx}>
                      Row {errRow.rowNumber}:{' '}
                      {errRow.errors.map((e) => `${e.field} (${e.message})`).join('; ')}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center gap-2">
              <Link to="/inventory">
                <Button size="sm">View Inventory</Button>
              </Link>
              <Button variant="outline" size="sm" onClick={handleReset}>
                Import Another CSV
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
