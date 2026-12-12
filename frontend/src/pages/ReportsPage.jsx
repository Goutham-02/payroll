import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { Button, Card, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiDownload, apiRequest } from '../lib/apiClient';

const PRIMARY_REPORTS = [
  {
    reportType: 'PAYSHEET_XLSX',
    title: 'Combined Paysheet, PF & ESI Workbook (.xlsx)',
    subtitle:
      'Three-sheet Form-T workbook ("Paysheet" landscape + "PF" portrait w/ A/c 1, 10, 2, 21 + "ESI" portrait) with live Excel formulas and cross-sheet links.',
    badge: '3 Sheets (.xlsx)',
    icon: FileSpreadsheet,
  },
  {
    reportType: 'EPFO_ECR_TXT',
    title: 'EPFO ECR 2.0 Upload File (.txt)',
    subtitle:
      'Headerless #~# delimited statutory upload file (11 integer fields, character-set checked, duplicate UANs blocked).',
    badge: 'ECR 2.0 (.txt)',
    icon: FileText,
  },
  {
    reportType: 'ESIC_XLS',
    title: 'ESIC Monthly Contribution File (.xls)',
    subtitle:
      'Legacy Excel 97–2003 (BIFF8) upload file with IP Number, Days, Total Wages, Zero-Wage Reason Code & Last Working Day (dd/mm/yyyy).',
    badge: 'BIFF8 (.xls)',
    icon: FileSpreadsheet,
  },
];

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

  const { data, isLoading } = useQuery({
    queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear],
    queryFn: () =>
      apiRequest(
        `/companies/${selectedCompanyId}/reports?month=${selectedMonth}&year=${selectedYear}`,
      ),
    enabled: Boolean(selectedCompanyId),
  });

  const run = data?.run;
  const files = data?.files ?? [];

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
      void queryClient.invalidateQueries({
        queryKey: ['reports', selectedCompanyId, selectedMonth, selectedYear],
      });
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-normal tracking-tight text-google-text">
            Statutory &amp; Paysheet Reports
          </h1>
          <p className="mt-1 text-sm text-google-textMuted">
            Generate pre-flight validated statutory uploads and Excel paysheets from calculated or
            locked payroll snapshots.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <StatusPill tone={run?.status === 'LOCKED' ? 'success' : run ? 'info' : 'neutral'}>
            {run ? `Run Status: ${run.status}` : 'Run Not Calculated'}
          </StatusPill>
          {run?.status === 'LOCKED' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-google-surfaceAlt px-3 py-1 text-xs font-medium text-google-text">
              <ShieldCheck className="h-3.5 w-3.5 text-google-green" />
              Reading Immutable Snapshot
            </span>
          )}
        </div>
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

      <div className="grid gap-4 md:grid-cols-3">
        {PRIMARY_REPORTS.map((item) => {
          const Icon = item.icon;
          const isBusy = generateMutation.isPending && generatingType === item.reportType;
          return (
            <Card key={item.reportType} className="flex flex-col justify-between gap-4 p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-google-blueSoft text-google-blue">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <StatusPill tone="info">{item.badge}</StatusPill>
                </div>
                <h2 className="mt-4 text-base font-medium text-google-text">{item.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-google-textMuted">
                  {item.subtitle}
                </p>
              </div>

              <Button
                type="button"
                variant="primary"
                disabled={!selectedCompanyId || !run || run.status === 'DRAFT' || generateMutation.isPending}
                onClick={() => generateMutation.mutate(item.reportType)}
                className="w-full"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {isBusy ? 'Generating...' : 'Generate & Download'}
              </Button>
            </Card>
          );
        })}
      </div>

      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-google-textMuted" aria-hidden="true" />
            <h2 className="text-base font-medium text-google-text">
              Generated Files Archive ({files.length})
            </h2>
          </div>
          <span className="text-xs text-google-textMuted">
            Stored with SHA-256 checksum per payroll run
          </span>
        </div>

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
      </Card>
    </div>
  );
}
