import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Download, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, StatusPill } from '../components/ui/Primitives';
import { useWorkspace } from '../hooks/useWorkspace';
import { ApiClientError, apiDownload, apiRequest } from '../lib/apiClient';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function statusTone(status) {
  if (status === 'LOCKED') return 'green';
  if (status === 'APPROVED') return 'blue';
  if (status === 'VERIFIED') return 'amber';
  return 'neutral';
}

export function PayrollHistoryPage() {
  const { selectedCompanyId, setSelectedMonth, setSelectedYear } = useWorkspace();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState(null);

  const { data: runs = [], isLoading } = useQuery({
    queryKey: ['payroll-history', selectedCompanyId],
    queryFn: () => apiRequest(`/companies/${selectedCompanyId}/payroll/history`),
    enabled: Boolean(selectedCompanyId),
  });

  const handleOpenPeriod = (run) => {
    setSelectedMonth(run.month);
    setSelectedYear(run.year);
    navigate('/payroll');
  };

  const handleDownloadReport = async (report) => {
    try {
      setErrorMsg(null);
      await apiDownload(
        `/companies/${selectedCompanyId}/reports/${report.id}/download`,
        report.fileName,
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Download failed');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-normal tracking-tight text-google-text">
          Payroll Run History &amp; Archived Downloads
        </h1>
        <p className="mt-1 text-sm text-google-textMuted">
          Browse past monthly payroll runs for the selected client firm and re-download stored
          report artifacts directly from immutable snapshots.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-google-red/40 bg-google-redSoft p-4 text-sm text-google-red"
        >
          {errorMsg}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-google-border px-5 py-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-google-textMuted" aria-hidden="true" />
            <h2 className="text-base font-medium text-google-text">
              Monthly Runs ({runs.length})
            </h2>
          </div>
        </div>

        <div className="table-wrapper">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-google-border bg-google-surfaceAlt/60 text-xs uppercase text-google-textMuted">
              <tr>
                <th className="px-4 py-3 font-medium">Period</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Employees</th>
                <th className="px-4 py-3 font-medium">Earned Gross</th>
                <th className="px-4 py-3 font-medium">Net Pay</th>
                <th className="px-4 py-3 font-medium">Archived Reports</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-google-border">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-google-textMuted">
                    Loading payroll history...
                  </td>
                </tr>
              ) : runs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-google-textMuted">
                    No payroll runs recorded yet for this firm.
                  </td>
                </tr>
              ) : (
                runs.map((run) => (
                  <tr key={run.id} className="align-top hover:bg-google-surfaceAlt/30">
                    <td className="px-4 py-3 font-medium text-google-text">
                      {MONTH_SHORT[(run.month ?? 1) - 1]} {run.year}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={statusTone(run.status)}>{run.status}</StatusPill>
                    </td>
                    <td className="px-4 py-3 text-google-text">{run.totalEmployees}</td>
                    <td className="px-4 py-3 text-google-text">₹{run.totalGross}</td>
                    <td className="px-4 py-3 font-medium text-google-text">₹{run.totalNetPay}</td>
                    <td className="px-4 py-3">
                      {run.reports?.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {run.reports.slice(0, 4).map((rep) => (
                            <button
                              key={rep.id}
                              type="button"
                              onClick={() => handleDownloadReport(rep)}
                              title={`Re-download ${rep.fileName}`}
                              className="inline-flex items-center gap-1 rounded-full border border-google-border bg-google-canvas px-2.5 py-1 text-xs text-google-text hover:bg-google-surfaceAlt"
                            >
                              <Download className="h-3 w-3 text-google-blue" />
                              {rep.reportType}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-google-textMuted">None generated</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="secondary"
                        onClick={() => handleOpenPeriod(run)}
                        className="px-3 py-1.5 text-xs"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                        Open Period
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
