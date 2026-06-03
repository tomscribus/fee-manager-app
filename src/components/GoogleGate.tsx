import { useEffect, useRef } from 'react';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

interface GoogleAccountsId {
  initialize: (cfg: {
    client_id:   string;
    callback:    (resp: { credential: string }) => void;
    hd?:         string;
    auto_select?: boolean;
  }) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleAccountsId } } }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';

export function GoogleGate({ onCredential, error }: { onCredential: (jwt: string) => void; error?: string }) {
  const btnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!CLIENT_ID) return;

    function init() {
      if (!window.google || !btnRef.current) return;
      window.google.accounts.id.initialize({
        client_id:   CLIENT_ID!,
        callback:    resp => onCredential(resp.credential),
        auto_select: false,
      });
      window.google.accounts.id.renderButton(btnRef.current, {
        theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill',
      });
    }

    if (window.google) { init(); return; }
    const existing = document.getElementById('gis-script') as HTMLScriptElement | null;
    if (existing) { existing.addEventListener('load', init); return; }

    const s = document.createElement('script');
    s.id = 'gis-script';
    s.src = GIS_SRC;
    s.async = true;
    s.defer = true;
    s.onload = init;
    document.head.appendChild(s);
  }, [onCredential]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm px-10 py-12 flex flex-col items-center gap-6 max-w-sm w-full">
        <div className="text-center space-y-1">
          <h1 className="text-lg font-semibold text-gray-900">Fee Manager</h1>
          <p className="text-sm text-gray-500">Connectez-vous avec votre compte Groupe Verlaine.</p>
        </div>

        {CLIENT_ID
          ? <div ref={btnRef} />
          : <p className="text-xs text-amber-600 text-center">Google Sign-In non configuré (VITE_GOOGLE_CLIENT_ID manquant).</p>}

        {error && <p className="text-sm text-red-600 text-center">{error}</p>}
      </div>
    </div>
  );
}
