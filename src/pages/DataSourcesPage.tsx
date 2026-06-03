import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getDataSources, createDataSource, updateDataSource, deleteDataSource, introspectDataSource, fetchFieldValues,
  type DataSource, type DataSourceProperty, type RoleFilter, type CreateDataSourcePayload,
} from '../api/datasources';

const EMPTY_FORM: CreateDataSourcePayload = {
  name:        '',
  url:         '',
  method:      'GET',
  headers:     {},
  properties:  [],
  roleFilters: [],
};

type DiscoveredProp = DataSourceProperty & { checked: boolean };

function DataSourceForm({ initial, editingId, onSave, onCancel }: {
  initial:   CreateDataSourcePayload;
  editingId: number | 'new';
  onSave:    (payload: CreateDataSourcePayload) => Promise<void>;
  onCancel:  () => void;
}) {
  const [form, setForm]           = useState<CreateDataSourcePayload>(initial);
  const [saving, setSaving]       = useState(false);
  const [fetching, setFetching]   = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [loadingField, setLoadingField] = useState<string | null>(null);
  const [discovered, setDiscovered] = useState<DiscoveredProp[] | null>(
    initial.properties.length > 0
      ? initial.properties.map(p => ({ ...p, checked: true }))
      : null
  );

  async function handleLoadValues(fieldName: string) {
    if (typeof editingId !== 'number') return;
    setLoadingField(fieldName);
    try {
      const values = await fetchFieldValues(editingId, fieldName);
      setDiscovered(prev => prev!.map(p => p.name === fieldName ? { ...p, values } : p));
    } catch { /* trop de valeurs ou erreur réseau — pas de dropdown */ } finally {
      setLoadingField(null);
    }
  }

  async function handleFetch() {
    if (!form.url) return;
    setFetching(true);
    setFetchError(null);
    try {
      const props = await introspectDataSource({
        url:          form.url,
        method:       'GET',
        headers:      {},
        datasourceId: typeof editingId === 'number' ? editingId : undefined,
      });
      const existingNames = new Set((discovered ?? []).filter(p => p.checked).map(p => p.name));
      setDiscovered(props.map(p => ({
        ...p,
        checked: existingNames.size === 0 ? true : existingNames.has(p.name),
      })));
    } catch (err) {
      setFetchError((err as Error).message);
    } finally {
      setFetching(false);
    }
  }

  function addRoleFilter() {
    setForm(f => ({ ...f, roleFilters: [...f.roleFilters, { role: '', urlParam: '', jwtClaim: '' }] }));
  }

  function updateRoleFilter(i: number, patch: Partial<RoleFilter>) {
    setForm(f => ({ ...f, roleFilters: f.roleFilters.map((rf, j) => j === i ? { ...rf, ...patch } : rf) }));
  }

  function removeRoleFilter(i: number) {
    setForm(f => ({ ...f, roleFilters: f.roleFilters.filter((_, j) => j !== i) }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const properties = discovered
        ? discovered.filter(p => p.checked).map(({ checked: _c, ...p }) => p)
        : form.properties;
      await onSave({ ...form, properties });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1">Nom de la ressource</label>
        <input
          required
          placeholder="ex: Devis CRM"
          value={form.name}
          onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-400 bg-gray-50 focus:bg-white"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-gray-500 mb-1">URL de l'endpoint</label>
        <input
          required
          placeholder="https://api.example.com/estimates?created_by={commercial_id}"
          value={form.url}
          onChange={e => setForm(f => ({ ...f, url: e.target.value }))}
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:border-blue-400 bg-gray-50 focus:bg-white"
        />
      </div>

      {/* Properties — fetch + checklist */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-medium text-gray-500">Propriétés exposées</label>
          <button
            type="button"
            disabled={!form.url || fetching}
            onClick={handleFetch}
            className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {fetching ? (
              <><span className="animate-spin inline-block w-3 h-3 border border-blue-400 border-t-transparent rounded-full" /> Récupération...</>
            ) : (
              <><span>↓</span> Récupérer depuis l'endpoint</>
            )}
          </button>
        </div>

        {fetchError && (
          <p className="text-xs text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-2">{fetchError}</p>
        )}

        {discovered === null && !fetchError && (
          <p className="text-xs text-gray-400 italic">
            Renseignez l'URL puis cliquez sur "Récupérer" pour détecter les propriétés automatiquement.
          </p>
        )}

        {discovered !== null && (
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <div className="grid grid-cols-[24px_1fr_1fr_80px_60px] gap-x-3 px-3 py-2 bg-gray-50 border-b border-gray-200">
              <span />
              <span className="text-xs font-medium text-gray-400">Champ</span>
              <span className="text-xs font-medium text-gray-400">Label</span>
              <span className="text-xs font-medium text-gray-400">Type</span>
              <span className="text-xs font-medium text-gray-400">Valeurs</span>
            </div>
            <div className="divide-y divide-gray-100 max-h-72 overflow-y-auto">
              {discovered.map((prop, i) => (
                <div key={prop.name} className={`grid grid-cols-[24px_1fr_1fr_80px_60px] gap-x-3 items-center px-3 py-2 transition-colors ${prop.checked ? 'bg-white' : 'bg-gray-50 opacity-60'}`}>
                  <input
                    type="checkbox"
                    checked={prop.checked}
                    onChange={e => setDiscovered(prev => prev!.map((p, j) => j === i ? { ...p, checked: e.target.checked } : p))}
                    className="w-4 h-4 accent-blue-500"
                  />
                  <span className="text-xs font-mono text-gray-600 truncate">{prop.name}</span>
                  <input
                    value={prop.label}
                    onChange={e => setDiscovered(prev => prev!.map((p, j) => j === i ? { ...p, label: e.target.value } : p))}
                    className="border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:border-blue-400 bg-transparent"
                  />
                  <select
                    value={prop.type}
                    onChange={e => setDiscovered(prev => prev!.map((p, j) => j === i ? { ...p, type: e.target.value as DataSourceProperty['type'], values: undefined } : p))}
                    className="border border-gray-200 rounded px-1 py-1 text-xs focus:outline-none focus:border-blue-400 bg-transparent"
                  >
                    <option value="string">string</option>
                    <option value="number">number</option>
                    <option value="boolean">boolean</option>
                  </select>
                  {prop.type === 'string' && typeof editingId === 'number' ? (
                    <button
                      type="button"
                      disabled={loadingField === prop.name}
                      onClick={() => handleLoadValues(prop.name)}
                      title="Charger les valeurs depuis l'API"
                      className="text-xs px-1.5 py-1 rounded border border-gray-200 hover:border-blue-300 hover:text-blue-500 text-gray-400 transition-colors disabled:opacity-40 truncate"
                    >
                      {loadingField === prop.name ? '…' : prop.values?.length ? `${prop.values.length} ✓` : '↓'}
                    </button>
                  ) : <span />}
                </div>
              ))}
            </div>
            <div className="px-3 py-2 bg-gray-50 border-t border-gray-200 flex items-center justify-between">
              <span className="text-xs text-gray-400">
                {discovered.filter(p => p.checked).length} / {discovered.length} sélectionnées
              </span>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setDiscovered(prev => prev!.map(p => ({ ...p, checked: true })))}
                  className="text-xs text-blue-500 hover:text-blue-700 transition-colors"
                >
                  Tout cocher
                </button>
                <button
                  type="button"
                  onClick={() => setDiscovered(prev => prev!.map(p => ({ ...p, checked: false })))}
                  className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
                >
                  Tout décocher
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Role filters */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-medium text-gray-500">Filtres par rôle JWT</label>
          <button
            type="button"
            onClick={addRoleFilter}
            className="text-xs font-medium px-2.5 py-1 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors"
          >
            + Ajouter
          </button>
        </div>

        {form.roleFilters.length === 0 ? (
          <p className="text-xs text-gray-400 italic">Aucun filtre — l'URL est appelée telle quelle.</p>
        ) : (
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <div className="grid grid-cols-[1fr_1fr_1fr_28px] gap-x-2 px-3 py-2 bg-gray-50 border-b border-gray-200">
              <span className="text-xs font-medium text-gray-400">Rôle</span>
              <span className="text-xs font-medium text-gray-400">Paramètre URL</span>
              <span className="text-xs font-medium text-gray-400">Claim JWT</span>
              <span />
            </div>
            <div className="divide-y divide-gray-100">
              {form.roleFilters.map((rf, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_1fr_28px] gap-x-2 items-center px-3 py-2">
                  <input
                    placeholder="ex: affiliate"
                    value={rf.role}
                    onChange={e => updateRoleFilter(i, { role: e.target.value })}
                    className="border border-gray-200 rounded px-2 py-1 text-xs font-mono focus:outline-none focus:border-blue-400 bg-transparent"
                  />
                  <input
                    placeholder="ex: affiliate_id"
                    value={rf.urlParam}
                    onChange={e => updateRoleFilter(i, { urlParam: e.target.value })}
                    className="border border-gray-200 rounded px-2 py-1 text-xs font-mono focus:outline-none focus:border-blue-400 bg-transparent"
                  />
                  <input
                    placeholder="ex: id_affiliate"
                    value={rf.jwtClaim}
                    onChange={e => updateRoleFilter(i, { jwtClaim: e.target.value })}
                    className="border border-gray-200 rounded px-2 py-1 text-xs font-mono focus:outline-none focus:border-blue-400 bg-transparent"
                  />
                  <button
                    type="button"
                    onClick={() => removeRoleFilter(i)}
                    className="text-gray-300 hover:text-red-400 transition-colors text-sm leading-none"
                  >✕</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-2 pt-2 border-t border-gray-100">
        <button
          type="submit"
          disabled={saving}
          className="bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          {saving ? 'Enregistrement...' : 'Enregistrer'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100 transition-colors"
        >
          Annuler
        </button>
      </div>
    </form>
  );
}

function DataSourceCard({ source, onEdit, onDelete }: {
  source:   DataSource;
  onEdit:   () => void;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [expanded, setExpanded]     = useState(false);

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
      <div className="p-4 flex items-start gap-4">
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-gray-800">{source.name}</p>
          <p className="text-xs text-gray-400 font-mono truncate mt-0.5">{source.url}</p>
          <div className="flex items-center gap-3 mt-1.5">
            <span className="text-xs text-gray-400">
              {source.properties.length} propriété{source.properties.length !== 1 ? 's' : ''}
            </span>
            <button
              onClick={() => setExpanded(v => !v)}
              className="text-xs text-blue-500 hover:text-blue-700 transition-colors"
            >
              {expanded ? 'Masquer ▴' : 'Détails ▾'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onEdit}
            className="text-xs text-gray-400 hover:text-blue-500 transition-colors px-2 py-1 rounded hover:bg-blue-50"
          >
            Modifier
          </button>
          {confirming ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-gray-500">Supprimer ?</span>
              <button
                onClick={() => { onDelete(); setConfirming(false); }}
                className="text-xs font-medium text-red-500 hover:text-red-700"
              >
                Oui
              </button>
              <button
                onClick={() => setConfirming(false)}
                className="text-xs text-gray-400 hover:text-gray-600"
              >
                Non
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirming(true)}
              className="text-gray-200 hover:text-red-400 transition-colors"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {expanded && source.properties.length > 0 && (
        <div className="border-t border-gray-100 px-4 py-3">
          <div className="grid grid-cols-3 gap-x-4 gap-y-1.5">
            <span className="text-xs font-medium text-gray-400">Nom</span>
            <span className="text-xs font-medium text-gray-400">Label</span>
            <span className="text-xs font-medium text-gray-400">Type</span>
            {source.properties.map((p, i) => (
              <>
                <span key={`n${i}`} className="text-xs font-mono text-gray-600">{p.name}</span>
                <span key={`l${i}`} className="text-xs text-gray-600">{p.label}</span>
                <span key={`t${i}`} className={`text-xs font-medium ${
                  p.type === 'number'  ? 'text-amber-500'  :
                  p.type === 'boolean' ? 'text-purple-500' :
                  'text-blue-500'
                }`}>{p.type}</span>
              </>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function DataSourcesPage() {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<number | 'new' | null>(null);

  const { data: sources = [], isLoading, error } = useQuery<DataSource[]>({
    queryKey: ['data-sources'],
    queryFn: getDataSources,
  });

  const editingSource = editingId && editingId !== 'new'
    ? sources.find(s => s.id === editingId)
    : null;

  async function handleSave(payload: CreateDataSourcePayload) {
    if (editingId === 'new') {
      await createDataSource(payload);
    } else if (typeof editingId === 'number') {
      await updateDataSource(editingId, payload);
    }
    queryClient.invalidateQueries({ queryKey: ['data-sources'] });
    setEditingId(null);
  }

  async function handleDelete(id: number) {
    await deleteDataSource(id);
    queryClient.invalidateQueries({ queryKey: ['data-sources'] });
  }

  return (
    <div className="p-8">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-2">
          <h1 className="text-2xl font-bold text-gray-800">Sources de données</h1>
          {editingId === null && (
            <button
              onClick={() => setEditingId('new')}
              className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              + Nouvelle source
            </button>
          )}
        </div>
        <p className="text-sm text-gray-400 mb-6">
          Définissez les endpoints dont les propriétés seront disponibles dans les conditions des règles.
          Le moteur utilise l'endpoint <code className="font-mono bg-gray-100 px-1 rounded text-xs">/estimates</code> directement — la source ci-dessous sert uniquement de catalogue de champs.
        </p>

        {editingId !== null && (
          <div className="bg-white rounded-xl border border-blue-200 shadow-sm p-5 mb-4">
            <h2 className="text-sm font-semibold text-gray-700 mb-4">
              {editingId === 'new' ? 'Nouvelle source de données' : `Modifier — ${editingSource?.name}`}
            </h2>
            <DataSourceForm
              initial={editingSource
                ? { name: editingSource.name, url: editingSource.url, method: editingSource.method, headers: editingSource.headers, properties: editingSource.properties, roleFilters: editingSource.roleFilters }
                : EMPTY_FORM
              }
              editingId={editingId}
              onSave={handleSave}
              onCancel={() => setEditingId(null)}
            />
          </div>
        )}

        {isLoading && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center text-gray-400 text-sm">
            Chargement...
          </div>
        )}

        {error && (
          <div className="bg-white rounded-xl border border-red-200 p-6 text-center text-red-500 text-sm">
            Erreur : {(error as Error).message}
          </div>
        )}

        {!isLoading && sources.length === 0 && editingId === null && (
          <div className="bg-white rounded-xl border border-gray-200 p-12 text-center text-gray-400 text-sm">
            Aucune source configurée. Créez-en une !
          </div>
        )}

        <div className="space-y-3">
          {sources.map(source => (
            <DataSourceCard
              key={source.id}
              source={source}
              onEdit={() => setEditingId(source.id)}
              onDelete={() => handleDelete(source.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
