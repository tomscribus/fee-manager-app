import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEV_IDENTITIES, devTokenFor, managerToken } from '../dev-identities';
import { getManagers } from '../api/managers';

interface Props {
  canImpersonate: boolean;          // n'affiche la bannière que si le backend l'autorise
  impersonating: string | null;     // token d'impersonation courant (null = soi)
  onImpersonate: (token: string | null) => void;
}

export function DevBanner({ canImpersonate, impersonating, onImpersonate }: Props) {
  const navigate    = useNavigate();
  const queryClient = useQueryClient();
  const [id, setId] = useState('');
  // Repli persistant : la bannière peut être masquée (réduite en badge), état gardé en
  // localStorage → reste masquée au reload. Hook AVANT tout return.
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('devBanner.collapsed') === '1');
  // Managers + leur périmètre (pour incarner un manager donné). Hook AVANT tout return.
  const { data: managers = [] } = useQuery({ queryKey: ['managers'], queryFn: getManagers, enabled: canImpersonate });

  if (!canImpersonate) return null;

  function setHidden(v: boolean) {
    setCollapsed(v);
    localStorage.setItem('devBanner.collapsed', v ? '1' : '0');
  }

  // Masquée : petit badge discret qui la ré-ouvre au clic. Si une impersonation est active,
  // on le signale clairement (sécurité : ne pas oublier qu'on incarne quelqu'un).
  if (collapsed) {
    return (
      <button
        onClick={() => setHidden(false)}
        title="Ouvrir les outils dev / impersonation"
        className={`fixed top-4 right-4 z-50 flex items-center gap-1.5 text-xs rounded-full px-3 py-1.5 shadow-lg transition-opacity ${
          impersonating
            ? 'bg-amber-500 text-white opacity-90 hover:opacity-100'
            : 'bg-gray-900 text-gray-300 opacity-40 hover:opacity-100'
        }`}
      >
        🎭 {impersonating ? 'impersonation active' : 'dev'}
      </button>
    );
  }

  function apply(token: string | null) {
    onImpersonate(token);
    queryClient.clear();
    navigate('/statements');
  }

  function handleCustom(e: FormEvent) {
    e.preventDefault();
    const n = Number(id);
    if (!Number.isInteger(n) || n <= 0) return;
    apply(devTokenFor(n));
    setId('');
  }

  // "Moi" = pas d'impersonation (le vrai admin). Les autres identités = incarner un rôle.
  const targets = DEV_IDENTITIES.filter(d => d.label !== 'Admin');

  return (
    <div className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-gray-900 text-white text-xs rounded-xl px-3 py-2 shadow-lg opacity-80 hover:opacity-100 transition-opacity">
      <span className="text-gray-400 mr-1">incarner</span>
      <button
        onClick={() => apply(null)}
        className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
          !impersonating ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-700'
        }`}
      >Moi</button>
      {targets.map(({ label, token }) => (
        <button
          key={label}
          onClick={() => apply(token)}
          className={`px-2.5 py-1 rounded-lg transition-colors font-medium ${
            impersonating === token ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-700'
          }`}
        >{label}</button>
      ))}

      {managers.length > 0 && (
        <>
          <span className="w-px h-4 bg-gray-700 mx-1" />
          <span className="text-gray-400">managers</span>
          {managers.map(m => {
            const token = managerToken(m);
            return (
              <button
                key={m.id_crmuser}
                onClick={() => apply(token)}
                title={`gère ${m.managed_crmusers.length} crmuser(s)`}
                className={`px-2.5 py-1 rounded-lg transition-colors font-medium ${
                  impersonating === token ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-700'
                }`}
              >👔 {m.user_name}</button>
            );
          })}
        </>
      )}

      <span className="w-px h-4 bg-gray-700 mx-1" />

      {/* Incarne n'importe quel crmuser par son id (interne ou agence). */}
      <form onSubmit={handleCustom} className="flex items-center gap-1">
        <input
          value={id}
          onChange={e => setId(e.target.value)}
          inputMode="numeric"
          placeholder="crmuser_id"
          className="w-24 bg-gray-800 rounded-lg px-2 py-1 placeholder-gray-500 focus:outline-none"
        />
        <button type="submit" className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 font-medium">→</button>
      </form>

      {/* Masquer la bannière (réduite en badge, persistant). */}
      <span className="w-px h-4 bg-gray-700 mx-1" />
      <button
        onClick={() => setHidden(true)}
        title="Masquer"
        className="px-1.5 py-1 rounded-lg text-gray-400 hover:bg-gray-700 hover:text-white font-medium"
      >✕</button>
    </div>
  );
}
