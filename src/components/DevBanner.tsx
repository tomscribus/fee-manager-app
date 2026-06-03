import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { DEV_IDENTITIES, DEV_AUTH_ENABLED, devTokenFor } from '../dev-identities';

interface Props {
  currentToken: string;
  onSwitch: (token: string) => void;
}

export function DevBanner({ currentToken, onSwitch }: Props) {
  const navigate     = useNavigate();
  const queryClient  = useQueryClient();
  const [role, setRole] = useState<'commercial' | 'affilié'>('commercial');
  const [id, setId]     = useState('');

  if (!DEV_AUTH_ENABLED) return null;

  function handleSwitch(token: string) {
    onSwitch(token);
    queryClient.clear();
    navigate('/statements');
  }

  function handleCustom(e: FormEvent) {
    e.preventDefault();
    const n = Number(id);
    if (!Number.isInteger(n) || n <= 0) return;
    handleSwitch(devTokenFor(role, n));
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-gray-900 text-white text-xs rounded-xl px-3 py-2 shadow-lg opacity-80 hover:opacity-100 transition-opacity">
      <span className="text-gray-400 mr-1">dev</span>
      {DEV_IDENTITIES.map(({ label, token }) => (
        <button
          key={label}
          onClick={() => handleSwitch(token)}
          className={`px-2.5 py-1 rounded-lg transition-colors font-medium ${
            currentToken === token
              ? 'bg-blue-600 text-white'
              : 'text-gray-300 hover:bg-gray-700'
          }`}
        >
          {label}
        </button>
      ))}

      <span className="w-px h-4 bg-gray-700 mx-1" />

      {/* Impersonate any commercial/affilié by typing its id. */}
      <form onSubmit={handleCustom} className="flex items-center gap-1">
        <select
          value={role}
          onChange={e => setRole(e.target.value as 'commercial' | 'affilié')}
          className="bg-gray-800 rounded-lg px-1.5 py-1 focus:outline-none"
        >
          <option value="commercial">commercial</option>
          <option value="affilié">affilié</option>
        </select>
        <input
          value={id}
          onChange={e => setId(e.target.value)}
          inputMode="numeric"
          placeholder={role === 'affilié' ? 'id_affiliate' : 'crmuser_id'}
          className="w-24 bg-gray-800 rounded-lg px-2 py-1 placeholder-gray-500 focus:outline-none"
        />
        <button type="submit" className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 font-medium">→</button>
      </form>
    </div>
  );
}
