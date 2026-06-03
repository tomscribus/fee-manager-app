import { NavLink } from 'react-router-dom';

const ADMIN_NAV = [
  { to: '/',             label: 'Règles',     icon: '⚡', end: true },
  { to: '/rule-sets',    label: 'Sets',       icon: '📦', end: true },
  { to: '/statements',   label: 'Statements', icon: '📄', end: false },
  { to: '/data-sources', label: 'Ressources', icon: '🔌', end: true },
  { to: '/audit',        label: 'Audit',      icon: '🛡️', end: true },
];

const COMMERCIAL_NAV = [
  { to: '/statements', label: 'Statements', icon: '📄', end: false },
];

interface Props {
  children: React.ReactNode;
  role:     string;
  name?:    string;
}

export function Layout({ children, role, name }: Props) {
  const isAdmin = role === 'admin';
  const nav     = isAdmin ? ADMIN_NAV : COMMERCIAL_NAV;

  return (
    <div className="flex min-h-screen bg-gray-50">
      <aside className="w-56 shrink-0 bg-white border-r border-gray-200 flex flex-col">
        <div className="px-5 py-5 border-b border-gray-100">
          <span className="text-sm font-bold text-gray-800 tracking-tight">
            {isAdmin ? 'Rule Engine' : 'Mon espace'}
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {nav.map(({ to, label, icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-800'
                }`
              }
            >
              <span className="text-base leading-none">{icon}</span>
              {label}
            </NavLink>
          ))}
        </nav>

        {name && (
          <div className="px-3 py-4 border-t border-gray-100">
            <p className="px-3 py-1 text-xs text-gray-400 truncate">{name}</p>
          </div>
        )}
      </aside>

      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
