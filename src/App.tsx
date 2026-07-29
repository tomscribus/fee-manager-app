import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { DevBanner } from './components/DevBanner';
import { RulesListPage } from './pages/RulesListPage';
import { RuleFormPage } from './pages/RuleFormPage';
import { StatementsListPage } from './pages/StatementsListPage';
import { CommissionsPage } from './pages/CommissionsPage';
import { StatementDetailPage } from './pages/StatementDetailPage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { RuleSetsPage } from './pages/RuleSetsPage';
import { AuditPage } from './pages/AuditPage';
import { MyBillingPage } from './pages/MyBillingPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { AdvancesPage } from './pages/AdvancesPage';
import { MonEspacePage } from './pages/MonEspacePage';
import { MonEspaceStatementPage } from './pages/MonEspaceStatementPage';
import { PrevisionnelPage } from './pages/PrevisionnelPage';
import { useAuth } from './hooks/useAuth';
import { PERM, can, isBackOffice } from './auth/perms';
import { ssoLogout } from './auth/sso';

export default function App() {
  const { token, identity, denied, impersonateAs, impersonating } = useAuth();

  // Token IdP valide mais compte NON autorisé sur fee-manager (pas de compte CRM ni permission).
  if (denied) return <AccessDenied />;
  if (!identity) return null;

  const backOffice = isBackOffice(identity.perms);   // au moins une perm fees.*

  return (
    <BrowserRouter>
      <DevBanner canImpersonate={identity.canImpersonate} impersonating={impersonating} onImpersonate={impersonateAs} />
      <Layout perms={identity.perms} name={identity.name}>
        <Routes>
          {/* Vue partagée : back-office (gestion) vs payé (espace perso) */}
          <Route
            path="/statements"
            element={backOffice ? <StatementsListPage /> : <MonEspacePage token={token} />}
          />
          <Route
            path="/statements/:id"
            element={backOffice ? <StatementDetailPage /> : <MonEspaceStatementPage token={token} />}
          />

          {/* Prévisionnel du commercial : ses commissions à venir (mois courant), lecture seule */}
          <Route path="/previsionnel" element={<PrevisionnelPage token={token} />} />

          {/* Self-service : chaque payé édite SES infos de facturation */}
          <Route path="/facturation" element={<MyBillingPage />} />

          {/* Back-office : chaque route gardée par SA permission */}
          {can(identity.perms, PERM.STATEMENTS) && (
            <Route path="/commissions" element={<CommissionsPage />} />
          )}
          {can(identity.perms, PERM.CONFIG) && (
            <>
              <Route path="/rules"        element={<RulesListPage />} />
              <Route path="/rules/:id"    element={<RuleFormPage />} />
              <Route path="/rule-sets"    element={<RuleSetsPage />} />
              <Route path="/data-sources" element={<DataSourcesPage />} />
            </>
          )}
          {can(identity.perms, PERM.AUDIT) && <Route path="/audit" element={<AuditPage />} />}
          {can(identity.perms, PERM.PAYMENTS) && (
            <>
              <Route path="/paiements" element={<PaymentsPage />} />
              <Route path="/avances"   element={<AdvancesPage />} />
            </>
          )}

          <Route path="*" element={<Navigate to="/statements" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}

// Compte authentifié à l'IdP mais sans accès fee-manager (ni compte CRM, ni permission).
// Message clair + « changer de compte » (au lieu d'une page blanche).
function AccessDenied() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md text-center bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 p-8">
        <div className="text-4xl mb-3">🚫</div>
        <h1 className="text-lg font-bold text-gray-800">Accès non autorisé</h1>
        <p className="text-sm text-gray-500 mt-2">
          Ce compte n'a pas accès à fee-manager. Connectez-vous avec votre compte Groupe Verlaine,
          ou contactez un administrateur si vous pensez que c'est une erreur.
        </p>
        <button
          onClick={() => ssoLogout()}
          className="mt-5 text-sm font-medium px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition-colors"
        >
          Changer de compte
        </button>
      </div>
    </div>
  );
}
