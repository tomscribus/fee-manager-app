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
import { MonEspacePage } from './pages/MonEspacePage';
import { MonEspaceStatementPage } from './pages/MonEspaceStatementPage';
import { useAuth } from './hooks/useAuth';
import { useGoogleGate } from './hooks/useGoogleGate';
import { GoogleGate } from './components/GoogleGate';

export default function App() {
  const gate = useGoogleGate();
  const { token, identity, impersonateAs, impersonating } = useAuth();

  if (!gate.passed) return <GoogleGate onCredential={gate.signIn} error={gate.error} />;
  if (!identity) return null;

  return (
    <BrowserRouter>
      <DevBanner canImpersonate={identity.canImpersonate} impersonating={impersonating} onImpersonate={impersonateAs} />
      <Layout role={identity.role} name={identity.name} canPay={identity.canPay}>
        <Routes>
          {/* Shared routes — different component based on role */}
          <Route
            path="/statements"
            element={identity.role === 'admin'
              ? <StatementsListPage scope={identity.scope} />
              : <MonEspacePage token={token} />}
          />
          <Route
            path="/statements/:id"
            element={identity.role === 'admin'
              ? <StatementDetailPage />
              : <MonEspaceStatementPage token={token} />}
          />

          {/* Self-service : chaque payé édite SES infos de facturation */}
          <Route path="/facturation" element={<MyBillingPage />} />

          {/* Admin-only routes */}
          {identity.role === 'admin' && (
            <>
              <Route path="/rules"          element={<RulesListPage />} />
              <Route path="/rules/:id"      element={<RuleFormPage />} />
              <Route path="/rule-sets"      element={<RuleSetsPage />} />
              <Route path="/commissions"    element={<CommissionsPage />} />
              <Route path="/data-sources"   element={<DataSourcesPage />} />
              <Route path="/audit"          element={<AuditPage />} />
              {/* Paiements : réservé au DAF (canPay) */}
              {identity.canPay && <Route path="/paiements" element={<PaymentsPage />} />}
            </>
          )}

          <Route path="*" element={<Navigate to="/statements" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}
