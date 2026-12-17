import { NavLink, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { masterRollPath } from '../lib/navigation';
import { EmployeesPage } from './EmployeesPage';
import { SalaryPage } from './SalaryPage';

const sections = [
  { path: masterRollPath, id: 'employees', label: 'Employees' },
  { path: `${masterRollPath}/salary-revisions`, id: 'revisions', label: 'Salary revisions' },
  { path: `${masterRollPath}/salary-components`, id: 'components', label: 'Salary components' },
  { path: `${masterRollPath}/salary-structures`, id: 'structures', label: 'Salary structures' },
];

export function MasterRollPage() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const section = sections.find((item) => item.path === pathname.toLowerCase().replace(/\/$/, ''));

  if (!section) return <Navigate to={masterRollPath} replace />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight text-google-text">Master Roll</h1>
      <nav aria-label="Master Roll" className="flex flex-wrap gap-1 border-b border-google-border">
        {sections.map((item) => {
          const target = new URLSearchParams(params);
          if (item.id !== 'revisions' && item.id !== section.id) target.delete('employee');

          return (
            <NavLink
              key={item.id}
              end
              to={{ pathname: item.path, search: target.toString() }}
              className={({ isActive }) =>
                `rounded-t-lg border-b-2 px-3 py-2.5 text-sm font-medium ${
                  isActive
                    ? 'border-google-blue text-google-blueText'
                    : 'border-transparent text-google-textMuted hover:bg-google-surfaceAlt hover:text-google-text'
                }`
              }
            >
              {item.label}
            </NavLink>
          );
        })}
      </nav>
      {section.id === 'employees' ? (
        <EmployeesPage />
      ) : (
        <SalaryPage key={section.id} section={section.id} />
      )}
    </div>
  );
}
