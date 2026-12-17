import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Download, History } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { WorkbookPreview } from '../components/WorkbookPreview';
import { Button, Card } from '../components/ui/Primitives';
import { useAuth } from '../hooks/useAuth';
import { useWorkspace } from '../hooks/useWorkspace';
import { usePeriodReports } from '../hooks/usePeriodReports';
import { ApiClientError, apiDownload, apiRequest } from '../lib/apiClient';
import { formatPayrollPeriod } from '../lib/payrollWorkflow';

const downloads = {
  paysheet: [['PAYSHEET_XLSX', 'payroll workbook (.xlsx)']],
  epf: [
    ['EPF_CALC_XLSX', 'EPF calculation (.xlsx)'],
    ['EPFO_ECR_TXT', 'ECR portal upload file (.txt)'],
  ],
  esi: [
    ['ESI_CALC_XLSX', 'ESI calculation (.xlsx)'],
    ['ESIC_XLS', 'ESIC portal upload file (.xls)'],
  ],
};
const tabs = Object.keys(downloads);
const reportLabels = Object.fromEntries(Object.values(downloads).flat());

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function ReportsPage() {
  const { selectedCompanyId, selectedMonth, selectedYear } = useWorkspace();
  const queryClient = useQueryClient();

  const [errorBanner, setErrorBanner] = useState(null);
  const [blockingIssues, setBlockingIssues] = useState([]);
  const [downloadingId, setDownloadingId] = useState(null);

  const { user } = useAuth();
  const canGenerate = ['ADMIN', 'CONSULTANT'].includes(user.role);
  const [params, setParams] = useSearchParams();
  const tab = tabs.includes(params.get('tab')) ? params.get('tab') : 'paysheet';
  const { data, isLoading, error: periodError, refetch } = usePeriodReports();
  const period = formatPayrollPeriod(selectedMonth, selectedYear);
  const run = data?.run;
  const files = data?.files ?? [];
  const calculated = Boolean(run && run.status !== 'DRAFT');
  const preview = useQuery({
    queryKey: ['report-preview', selectedCompanyId, selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/reports/preview?month=${selectedMonth}&year=${selectedYear}`,
      ),
    enabled: calculated,
    staleTime: 0,
  });

  const generateMutation = useMutation({
    mutationFn: async (reportType) => {
      const report = await apiRequest(`/companies/${selectedCompanyId}/reports/generate`, {
        method: 'POST',
        body: JSON.stringify({
          month: selectedMonth,
          year: selectedYear,
          reportType,
        }),
      });
      void queryClient.invalidateQueries({
        queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear],
      });
      void queryClient.invalidateQueries({ queryKey: ['payroll-history', selectedCompanyId] });
      try {
        await apiDownload(
          `/companies/${selectedCompanyId}/reports/${report.id}/download`,
          report.fileName,
        );
      } catch {
        throw new Error('File generated. Try downloading it from Generated files.');
      }
    },
    onMutate: () => {
      setErrorBanner(null);
      setBlockingIssues([]);
    },
    onError: (error) => {
      setErrorBanner(error.message || 'Couldn’t generate this report.');
      setBlockingIssues(
        error instanceof ApiClientError ? (error.details?.blockingIssues ?? []) : [],
      );
    },
  });

  const handleDownloadExisting = async (file) => {
    setErrorBanner(null);
    setBlockingIssues([]);
    setDownloadingId(file.id);
    try {
      await apiDownload(
        `/companies/${selectedCompanyId}/reports/${file.id}/download`,
        file.fileName,
      );
    } catch (error) {
      setErrorBanner(
        error instanceof ApiClientError ? error.message : 'Couldn’t download this file.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="mt-1 text-sm text-google-textMuted">{period}</p>
      </div>
      {errorBanner && (
        <div
          role="alert"
          className="rounded-2xl border border-google-red/40 bg-google-redSoft p-4 text-sm text-google-red"
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          {blockingIssues.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-6 text-xs">
              {blockingIssues.map((issue, idx) => (
                <li key={`${issue.code}-${idx}`}>
                  <span className="font-semibold">[{issue.code}]</span> {issue.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Card className="overflow-hidden">
        <div
          role="tablist"
          aria-label="Workbook sheets"
          className="flex gap-1 border-b border-google-border px-3"
        >
          {tabs.map((id, i) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-controls="workbook-panel"
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setParams({ tab: id })}
              onKeyDown={(event) => {
                const next = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[
                  event.key
                ];
                if (next === undefined) return;
                event.preventDefault();
                setParams({ tab: tabs[next] });
                document.getElementById(`tab-${tabs[next]}`)?.focus();
              }}
              className={`border-b-2 px-4 py-3 text-sm font-semibold ${tab === id ? 'border-google-blue text-google-blueText' : 'border-transparent text-google-textMuted hover:text-google-text'}`}
            >
              {id === 'paysheet' ? 'Paysheet' : id.toUpperCase()}
            </button>
          ))}
        </div>
        <div role="tabpanel" id="workbook-panel" aria-labelledby={`tab-${tab}`}>
          {canGenerate && calculated && !periodError && (
            <div className="flex flex-wrap gap-2 border-b border-google-border px-4 py-3 sm:px-5">
              {downloads[tab].map(([type, label], index) => (
                <Button
                  key={type}
                  variant={index === 0 ? 'primary' : 'secondary'}
                  disabled={generateMutation.isPending || Boolean(downloadingId)}
                  onClick={() => generateMutation.mutate(type)}
                  className="max-w-full text-left"
                >
                  <Download size={16} className="shrink-0" aria-hidden="true" />
                  {generateMutation.isPending && generateMutation.variables === type
                    ? 'Generating…'
                    : `Generate and download ${label}`}
                </Button>
              ))}
            </div>
          )}
          {periodError || preview.isError ? (
            <div className="flex flex-wrap items-center gap-3 p-5 text-sm">
              <p role="alert" className="text-google-red">
                {periodError
                  ? 'Couldn’t load reports for this firm and period.'
                  : 'Couldn’t load the workbook preview.'}
              </p>
              <Button
                variant="secondary"
                onClick={() => (periodError ? refetch() : preview.refetch())}
              >
                Retry
              </Button>
            </div>
          ) : !selectedCompanyId ? (
            <p className="p-5 text-sm text-google-textMuted">
              Select a client firm to view reports.
            </p>
          ) : isLoading || preview.isLoading ? (
            <p role="status" className="p-5 text-sm text-google-textMuted">
              Loading payroll results…
            </p>
          ) : !calculated ? (
            <div className="p-5">
              <p className="text-sm text-google-textMuted">
                Calculate payroll for this period to see the workbook.
              </p>
              <Link className="flow-link mt-2" to="/payroll">
                Go to payroll run →
              </Link>
            </div>
          ) : !preview.data?.[tab] ? (
            <p className="p-5 text-sm text-google-textMuted">
              There are no payroll results to preview for this period.
            </p>
          ) : (
            <>
              {preview.data[tab].rows.length > 0 && (
                <p className="px-5 py-3 text-sm text-google-textMuted">
                  {preview.data[tab].rows.length}{' '}
                  {preview.data[tab].rows.length === 1 ? 'employee' : 'employees'} · Amounts in ₹
                </p>
              )}
              <WorkbookPreview key={tab} tab={tab} sheet={preview.data[tab]} />
            </>
          )}
        </div>
      </Card>

      <details className="rounded-2xl border border-google-border bg-google-surface p-5">
        <summary className="cursor-pointer text-sm font-medium">
          <History className="mr-2 inline h-4 w-4" aria-hidden="true" />
          Generated files ({files.length})
        </summary>
        <div className="table-wrapper mt-3">
          <table className="w-full table-fixed text-left text-sm">
            <thead className="border-b border-google-border bg-google-surfaceAlt/60 text-xs uppercase text-google-textMuted">
              <tr>
                <th scope="col" className="px-2 py-3 font-medium sm:px-4">
                  File
                </th>
                <th scope="col" className="hidden w-20 px-4 py-3 font-medium md:table-cell">
                  Size
                </th>
                <th scope="col" className="hidden w-36 px-4 py-3 font-medium lg:table-cell">
                  SHA-256
                </th>
                <th scope="col" className="hidden w-40 px-4 py-3 font-medium sm:table-cell">
                  Generated
                </th>
                <th scope="col" className="w-28 px-2 py-3 text-right font-medium sm:w-36 sm:px-4">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-google-border">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-google-textMuted">
                    Loading archived reports...
                  </td>
                </tr>
              ) : periodError ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-google-textMuted">
                    Generated files are unavailable. Use Retry above to reload.
                  </td>
                </tr>
              ) : files.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-google-textMuted">
                    No report files generated yet for {period}.
                  </td>
                </tr>
              ) : (
                files.map((f) => (
                  <tr key={f.id} className="hover:bg-google-surfaceAlt/30">
                    <td className="px-2 py-3 sm:px-4">
                      <div className="break-words font-medium text-google-text">{f.fileName}</div>
                      <div className="mt-1 text-xs text-google-textMuted">
                        {reportLabels[f.reportType] ?? f.reportType}
                      </div>
                      <div className="mt-1 text-xs text-google-textMuted sm:hidden">
                        {new Date(f.generatedAt).toLocaleString()}
                      </div>
                    </td>
                    <td className="hidden px-4 py-3 text-google-textMuted md:table-cell">
                      {formatBytes(f.fileSizeBytes)}
                    </td>
                    <td className="hidden px-4 py-3 font-mono text-xs text-google-textMuted lg:table-cell">
                      {f.checksumSha256 ? `${f.checksumSha256.slice(0, 12)}…` : '—'}
                    </td>
                    <td className="hidden px-4 py-3 text-xs text-google-textMuted sm:table-cell">
                      {new Date(f.generatedAt).toLocaleString()}
                    </td>
                    <td className="px-2 py-3 text-right sm:px-4">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => handleDownloadExisting(f)}
                        disabled={generateMutation.isPending || Boolean(downloadingId)}
                        aria-label={`Download ${f.fileName}`}
                        className="px-3 py-1.5 text-xs"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {downloadingId === f.id ? 'Downloading…' : 'Download'}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
