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

const tabs = ['paysheet', 'epf', 'esi'];
const downloads = {
  paysheet: [],
  epf: [
    ['EPF_CALC_XLSX', 'EPF calculation (.xlsx)'],
    ['EPFO_ECR_TXT', 'ECR upload (.txt)'],
  ],
  esi: [
    ['ESI_CALC_XLSX', 'ESI calculation (.xlsx)'],
    ['ESIC_XLS', 'ESIC upload (.xls)'],
  ],
};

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
  const [generatingType, setGeneratingType] = useState(null);

  const { user } = useAuth();
  const canGenerate = ['ADMIN', 'CONSULTANT'].includes(user.role);
  const [params, setParams] = useSearchParams();
  const tab = tabs.includes(params.get('tab')) ? params.get('tab') : 'paysheet';
  const { data, isLoading, error: periodError } = usePeriodReports();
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
      setGeneratingType(reportType);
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
      await apiDownload(
        `/companies/${selectedCompanyId}/reports/${report.id}/download`,
        report.fileName,
      );
      return report;
    },
    onSuccess: () => {
      setErrorBanner(null);
      setBlockingIssues([]);
      setGeneratingType(null);
    },
    onError: (err) => {
      setGeneratingType(null);
      if (err instanceof ApiClientError) {
        setErrorBanner(err.message);
        setBlockingIssues(err.details?.blockingIssues ?? []);
      } else {
        setErrorBanner('Report generation failed');
        setBlockingIssues([]);
      }
    },
  });

  const handleDownloadExisting = async (file) => {
    try {
      setErrorBanner(null);
      await apiDownload(
        `/companies/${selectedCompanyId}/reports/${file.id}/download`,
        file.fileName,
      );
    } catch (err) {
      setErrorBanner(err instanceof ApiClientError ? err.message : 'Download failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        {canGenerate && calculated && (
          <Button
            disabled={generateMutation.isPending}
            onClick={() => generateMutation.mutate('PAYSHEET_XLSX')}
          >
            <Download size={16} />
            {generatingType === 'PAYSHEET_XLSX'
              ? 'Preparing workbook…'
              : 'Download payroll workbook (.xlsx)'}
          </Button>
        )}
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
          {periodError || preview.isError ? (
            <div role="alert" className="p-5 text-google-red">
              {(periodError || preview.error).message}
            </div>
          ) : !selectedCompanyId ? (
            <p className="p-5">Select a client firm to view its reports.</p>
          ) : isLoading || preview.isLoading ? (
            <p role="status" className="p-5">
              Loading payroll results…
            </p>
          ) : !calculated || !preview.data ? (
            <div className="p-5">
              <p className="text-sm text-google-textMuted">
                Calculate payroll for this month to see the workbook.
              </p>
              <Link className="flow-link mt-2" to="/payroll">
                Go to Payroll Run →
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <p className="text-sm text-google-textMuted">
                  {preview.data[tab].rows.length} employees · Amounts in ₹
                </p>
                {canGenerate && (
                  <div className="flex flex-wrap gap-2">
                    {downloads[tab].map(([type, label]) => (
                      <Button
                        key={type}
                        variant="secondary"
                        disabled={generateMutation.isPending}
                        onClick={() => generateMutation.mutate(type)}
                      >
                        <Download size={14} />
                        {generatingType === type ? 'Preparing…' : label}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
              <WorkbookPreview tab={tab} sheet={preview.data[tab]} />
            </>
          )}
        </div>
      </Card>

      <details className="rounded-2xl border border-google-border bg-google-surface p-5">
        <summary className="cursor-pointer text-sm font-medium">
          <History className="mx-2 inline h-4 w-4" />
          Generated files ({files.length})
        </summary>
        <div className="table-wrapper">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-google-border bg-google-surfaceAlt/60 text-xs uppercase text-google-textMuted">
              <tr>
                <th className="px-4 py-3 font-medium">Report Type</th>
                <th className="px-4 py-3 font-medium">File Name</th>
                <th className="px-4 py-3 font-medium">Size</th>
                <th className="px-4 py-3 font-medium">SHA-256</th>
                <th className="px-4 py-3 font-medium">Generated At</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-google-border">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-google-textMuted">
                    Loading archived reports...
                  </td>
                </tr>
              ) : files.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-google-textMuted">
                    No report files generated yet for {selectedMonth}/{selectedYear}.
                  </td>
                </tr>
              ) : (
                files.map((f) => (
                  <tr key={f.id} className="hover:bg-google-surfaceAlt/30">
                    <td className="px-4 py-3 font-medium text-google-text">{f.reportType}</td>
                    <td className="px-4 py-3 text-google-text">{f.fileName}</td>
                    <td className="px-4 py-3 text-google-textMuted">
                      {formatBytes(f.fileSizeBytes)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-google-textMuted">
                      {f.checksumSha256?.slice(0, 12)}...
                    </td>
                    <td className="px-4 py-3 text-xs text-google-textMuted">
                      {new Date(f.generatedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => handleDownloadExisting(f)}
                        className="px-3 py-1.5 text-xs"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Re-download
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
