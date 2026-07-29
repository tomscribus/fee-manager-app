import { NavLink } from 'react-router-dom';
import { SSO_MODE, ssoLogout } from '../auth/sso';
import { PERM, can, isBackOffice } from '../auth/perms';

type NavItem    = { to: string; label: string; icon: string; end: boolean };
type NavSection = { label?: string; items: NavItem[] };

// Nav back-office construite PAR PERMISSION : chaque entrée n'apparaît que si l'user a la
// permission Fees correspondante. Séparation Suivi (quotidien) vs Configuration (sensible).
function adminNav(perms: string[]): NavSection[] {
  const suivi: NavItem[] = [];
  if (can(perms, PERM.STATEMENTS)) suivi.push({ to: '/commissions', label: 'Commissions', icon: '💶', end: true });
  suivi.push({ to: '/statements', label: 'Relevés', icon: '📄', end: false });
  if (can(perms, PERM.PAYMENTS)) suivi.push({ to: '/paiements', label: 'Paiements', icon: '💸', end: true });
  if (can(perms, PERM.PAYMENTS)) suivi.push({ to: '/avances',   label: 'Avances',   icon: '🏦', end: true });
  if (can(perms, PERM.AUDIT))    suivi.push({ to: '/audit', label: 'Audit', icon: '🛡️', end: true });

  const sections: NavSection[] = [{ label: 'Suivi', items: suivi }];
  if (can(perms, PERM.CONFIG)) sections.push({ label: 'Configuration', items: [
    { to: '/rule-sets',    label: 'Groupes de règles',  icon: '📦', end: true },
    { to: '/rules',        label: 'Règles',             icon: '⚡', end: true },
    { to: '/data-sources', label: 'Sources de données', icon: '🔌', end: true },
  ]});
  return sections;
}

const COMMERCIAL_NAV: NavSection[] = [
  { items: [
    { to: '/statements',   label: 'Relevés',           icon: '📄', end: false },
    { to: '/previsionnel', label: 'Commissions à venir', icon: '📈', end: true },
    { to: '/facturation',  label: 'Facturation',       icon: '🏦', end: true },
  ]},
];

interface Props {
  children: React.ReactNode;
  perms:    string[];
  name?:    string;
}

export function Layout({ children, perms, name }: Props) {
  const isAdmin = isBackOffice(perms);
  const nav     = isAdmin ? adminNav(perms) : COMMERCIAL_NAV;

  return (
    <div className="flex min-h-screen bg-gray-50">
      <aside className="w-56 shrink-0 bg-white border-r border-gray-200 flex flex-col">
        <div className="px-5 py-5 border-b border-gray-100">
          <span className="text-sm font-bold text-gray-800 tracking-tight">
            {isAdmin ? 'Gestion des commissions' : 'Mes relevés de commissions'}
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 overflow-y-auto">
          {nav.map((section, i) => (
            <div key={section.label ?? i} className={i > 0 ? 'mt-6' : ''}>
              {section.label && (
                <p className="px-3 pb-1.5 text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                  {section.label}
                </p>
              )}
              <div className="space-y-1">
                {section.items.map(({ to, label, icon, end }) => (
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
              </div>
            </div>
          ))}
        </nav>

        {(name || SSO_MODE) && (
          <div className="px-3 py-4 border-t border-gray-100 space-y-1">
            {name && <p className="px-3 py-1 text-xs text-gray-400 truncate">{name}</p>}
            {SSO_MODE && (
              <button
                onClick={() => ssoLogout()}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-800 transition-colors"
              >
                <span className="text-base leading-none">↩</span>
                Déconnexion
              </button>
            )}
          </div>
        )}
      </aside>

      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
