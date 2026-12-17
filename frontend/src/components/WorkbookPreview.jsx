import { useState } from 'react';

const amount = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 2 });

function columns(tab, rates = []) {
  if (tab === 'paysheet')
    return [
      ['No.'],
      ['UAN'],
      ['ESI No.'],
      ['Name'],
      ['Days payable'],
      ['Rate of wages', 'Basic', 'HRA', 'Total'],
      ['Earned wages', 'Basic', 'HRA', 'Total'],
      ['Deductions', 'ESI', 'PF', 'Total'],
      ['Net pay'],
    ];
  if (tab === 'epf')
    return [
      ['No.'],
      ['Name'],
      ['UAN'],
      ['Paid days'],
      ['Earned EPF wages'],
      ['Employee share', `EPF · ${percent.format(rates[0])}`],
      ['Employer share', `EPF · ${percent.format(rates[1])}`, `EPS · ${percent.format(rates[2])}`],
      ['NCP days'],
    ];
  return [
    ['No.'],
    ['Name'],
    ['ESI No.'],
    ['Paid days'],
    ['Gross wages'],
    ['Employee contribution', percent.format(rates[0])],
  ];
}

export function WorkbookPreview({ tab, sheet }) {
  const groups = columns(tab, sheet.rates);
  const label = tab === 'paysheet' ? 'Paysheet' : tab.toUpperCase();
  const lastIdentityColumn = tab === 'paysheet' ? 3 : 2;
  const [hovered, setHovered] = useState(null);

  const showFormula = (e, meta) => {
    if (!meta) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setHovered({ meta, rect });
  };
  const hideFormula = () => setHovered(null);

  function renderRow(row, index, rowFormulas = []) {
    return (
      <tr key={index}>
        {row.map((value, i) => {
          const meta = rowFormulas?.[i] ?? null;
          const displayValue =
            typeof value === 'number' && i > lastIdentityColumn ? amount.format(value) : value;
          return (
            <td
              key={i}
              tabIndex={meta ? 0 : undefined}
              onMouseEnter={meta ? (e) => showFormula(e, meta) : undefined}
              onMouseLeave={meta ? hideFormula : undefined}
              onFocus={meta ? (e) => showFormula(e, meta) : undefined}
              onBlur={meta ? hideFormula : undefined}
              className={`whitespace-nowrap border-t border-google-border px-3 py-2.5 ${i > lastIdentityColumn ? 'text-right tabular-nums' : 'text-left'} ${meta ? 'cursor-help underline decoration-google-border decoration-dotted underline-offset-4 hover:bg-google-blueSoft/40 focus:bg-google-blueSoft/40 focus:outline-none' : ''}`}
            >
              {displayValue}
            </td>
          );
        })}
      </tr>
    );
  }
  return (
    <>
      {sheet.rows.length === 0 ? (
        <p className="p-5 text-sm text-google-textMuted">
          {tab === 'paysheet'
            ? 'No employees on this paysheet.'
            : `No employees covered by ${label} this period.`}
        </p>
      ) : (
        <div
          className="table-wrapper workbook-table max-h-[58dvh]"
          tabIndex={0}
          role="region"
          aria-label={`${label} calculations`}
        >
          <table className="w-full text-sm">
            <caption className="visually-hidden">{label} calculations and totals in rupees</caption>
            <thead className="sticky top-0 z-10 bg-google-surfaceAlt text-xs text-google-textMuted">
              <tr>
                {groups.map(([title, ...children]) => (
                  <th
                    key={title}
                    colSpan={children.length || 1}
                    rowSpan={children.length ? 1 : 2}
                    scope={children.length ? 'colgroup' : 'col'}
                    className="whitespace-nowrap border-r border-google-border px-3 py-2 text-center font-medium"
                  >
                    {title}
                  </th>
                ))}
              </tr>
              <tr>
                {groups.flatMap(([title, ...children]) =>
                  children.map((child) => (
                    <th
                      key={title + child}
                      scope="col"
                      className="whitespace-nowrap border-t border-google-border px-3 py-2 text-right font-medium"
                    >
                      {child}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, index) => renderRow(row, index, sheet.formulas?.[index]))}
            </tbody>
            <tfoot className="bg-google-blueSoft font-semibold text-google-blueText">
              {renderRow(sheet.total, 'total', sheet.totalFormulas)}
            </tfoot>
          </table>
        </div>
      )}
      {hovered && (
        <div
          role="tooltip"
          style={{
            left: Math.min(
              Math.max(12, hovered.rect.left + hovered.rect.width / 2),
              window.innerWidth - 16,
            ),
            top: hovered.rect.top > 96 ? hovered.rect.top - 8 : hovered.rect.bottom + 8,
            transform: hovered.rect.top > 96 ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
          }}
          className="pointer-events-none fixed z-50 max-w-xs rounded-xl border border-google-border bg-google-surface px-3 py-2 text-left text-xs shadow-lg"
        >
          <div className="font-medium text-google-text">{hovered.meta.explain}</div>
          <div className="mt-1 font-mono text-[11px] text-google-textMuted">
            {hovered.meta.excel}
          </div>
        </div>
      )}
      <section className="border-t border-google-border p-4 sm:p-5">
        <h3 className="mb-3 text-sm font-semibold">
          {tab === 'paysheet'
            ? 'Headcount'
            : tab === 'epf'
              ? 'Challan summary'
              : 'Contribution summary'}
        </h3>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {sheet.summary.map(([name, value]) => (
            <div
              key={name}
              className="flex items-baseline justify-between gap-3 border-b border-google-border py-2 text-sm"
            >
              <dt className="text-google-textMuted">{name}</dt>
              <dd className="font-medium tabular-nums">
                {tab !== 'paysheet' && '₹'}
                {amount.format(value)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
