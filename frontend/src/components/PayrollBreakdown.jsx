const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

function money(value) {
  return value == null ? '—' : currency.format(value);
}

const labels = {
  CONV: 'Conveyance',
  SPL: 'Special allowance',
  OVERTIME: 'Overtime',
  ADJ_OT: 'Overtime adjustment',
  ADJ_BONUS: 'Bonus',
  ADJ_INCENTIVE: 'Incentive',
  ADJ_ARREAR: 'Arrears',
  ADJ_OTHER_EARNING: 'Other earnings',
  ADJ_ADVANCE: 'Advance',
  ADJ_LOAN_RECOVERY: 'Loan recovery',
  ADJ_OTHER_DEDUCTION: 'Other deductions',
};

function componentRows(components) {
  return Object.entries(components ?? {}).map(([code, amount]) => [
    labels[code] ?? code.replaceAll('_', ' '),
    amount,
  ]);
}

function wageRows(components) {
  const { BASIC, HRA, ...other } = components ?? {};
  return [['Basic', BASIC], ['HRA', HRA], ...componentRows(other)];
}

function AmountTable({ title, rows, total }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-google-border">
      <table className="w-full text-left text-sm">
        <caption className="bg-google-surfaceAlt px-4 py-2 text-left font-semibold">
          {title}
        </caption>
        <tbody className="divide-y divide-google-border">
          {rows.map(([label, amount], index) => (
            <tr key={index}>
              <th scope="row" className="px-4 py-2 font-normal text-google-textMuted [overflow-wrap:anywhere]">
                {label}
              </th>
              <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                {money(amount)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-google-border bg-google-canvas font-semibold">
          <tr>
            <th scope="row" className="px-4 py-2">
              Total
            </th>
            <td className="px-4 py-2 text-right tabular-nums">{money(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function PayrollBreakdown({ line }) {
  const deductions = [
    ['Employee EPF', line.eeEpf],
    ['Employee ESI', line.eeEsi],
    ['Professional tax', line.pt],
    ...componentRows(line.deductionsJson),
  ];

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <AmountTable
          title="Rate of wages"
          rows={wageRows(line.formulaTrailJson?.earningsRates)}
          total={line.grossWages}
        />
        <AmountTable
          title="Earned wages"
          rows={wageRows(line.earningsJson)}
          total={line.earnedGross}
        />
      </div>
      <AmountTable title="Deductions" rows={deductions} total={line.totalDeductions} />
      <div className="flex justify-between rounded-xl bg-google-greenSoft px-4 py-3 font-semibold text-google-green">
        <span>Net pay</span>
        <span className="tabular-nums">{money(line.netPay)}</span>
      </div>
    </div>
  );
}
