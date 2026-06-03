import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { RulesListPage } from './pages/RulesListPage';
import { RuleFormPage } from './pages/RuleFormPage';
import { StatementsListPage } from './pages/StatementsListPage';
import { StatementDetailPage } from './pages/StatementDetailPage';
import { DataSourcesPage } from './pages/DataSourcesPage';
import { MonEspacePage } from './pages/MonEspacePage';
import { MonEspaceStatementPage } from './pages/MonEspaceStatementPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Vue commercial — sans sidebar admin */}
        <Route path="/mon-espace" element={<MonEspacePage />} />
        <Route path="/mon-espace/statements/:id" element={<MonEspaceStatementPage />} />

        {/* Vue admin — avec sidebar */}
        <Route
          path="/*"
          element={
            <Layout>
              <Routes>
                <Route path="/"               element={<RulesListPage />} />
                <Route path="/rules/:id"      element={<RuleFormPage />} />
                <Route path="/statements"     element={<StatementsListPage />} />
                <Route path="/statements/:id" element={<StatementDetailPage />} />
                <Route path="/data-sources"   element={<DataSourcesPage />} />
                <Route path="*"              element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
