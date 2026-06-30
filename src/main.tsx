import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SSO_MODE, ensureAuth } from './auth/sso';
import './index.css';

const queryClient = new QueryClient();

async function bootstrap() {
  // En mode SSO : garantir un access token (ou rediriger vers l'IdP) AVANT le rendu.
  // En mode dev : ensureAuth n'est pas appelé (dev banner / auto-login).
  if (SSO_MODE) await ensureAuth();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </QueryClientProvider>
    </StrictMode>,
  );
}

bootstrap();
