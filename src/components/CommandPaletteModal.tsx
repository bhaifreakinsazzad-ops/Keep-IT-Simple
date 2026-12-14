import { useEffect, useState } from 'react';
import { Search, Sparkles, X } from 'lucide-react';
import { searchOfficeApi, semanticSearchApi } from '../lib/api.ts';

interface CommandPaletteModalProps {
  officeSlug: string;
  officeName: string;
  actorId: string;
  onClose: () => void;
  onSwitchView: (mode: 'spatial' | 'list') => void;
  onSwitchZoom: (zoom: 'desk' | 'team' | 'agency' | 'studio3d' | 'ailab') => void;
}

export function CommandPaletteModal({
  officeSlug,
  officeName,
  actorId,
  onClose,
  onSwitchView,
  onSwitchZoom,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{
    contacts: Array<{ id: string; name: string; email: string }>;
    tasks: Array<{ id: string; title: string; status: string; due_at: string }>;
  }>({ contacts: [], tasks: [] });
  const [semanticMatches, setSemanticMatches] = useState<
    Array<{ id: string; kind: string; title: string; similarity: number }>
  >([]);
  const [semanticBusy, setSemanticBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      searchOfficeApi(officeSlug, query, actorId)
        .then((res) => {
          setResults({ contacts: res.contacts, tasks: res.tasks });
          setError(null);
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Search denied'));
    }, 120);
    return () => window.clearTimeout(timer);
  }, [officeSlug, query, actorId]);

  const handleSemanticMatch = async () => {
    if (!query.trim()) return;
    setSemanticBusy(true);
    setError(null);
    try {
      const res = await semanticSearchApi(officeSlug, actorId, { queryText: query.trim() });
      setSemanticMatches(res.matches.slice(0, 4));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Semantic search failed');
    } finally {
      setSemanticBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Office search and commands"
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#142328]/35 px-4 pt-20 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#142328]/18 bg-[#FBF8F1] p-4 shadow-2xl">
        <div className="flex items-center gap-2 border-b border-[#142328]/12 pb-3">
          <Search className="h-4 w-4 text-[#46575D]" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search contacts & tasks inside ${officeName} only…`}
            className="flex-1 bg-transparent text-sm text-[#142328] focus:outline-none"
          />
          <button
            type="button"
            disabled={semanticBusy || !query.trim()}
            onClick={handleSemanticMatch}
            className="inline-flex items-center gap-1 rounded-lg bg-[#006456] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>{semanticBusy ? 'Matching…' : 'AI Match'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="rounded-lg p-1.5 text-[#46575D] hover:bg-[#142328]/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2 border-b border-[#142328]/10 pb-3">
          <button
            type="button"
            onClick={() => {
              onSwitchView('spatial');
              onClose();
            }}
            className="rounded-lg border border-[#142328]/16 bg-[#F5F1E8] px-2.5 py-1 text-xs font-medium text-[#142328]"
          >
            Go to Spatial Desk
          </button>
          <button
            type="button"
            onClick={() => {
              onSwitchView('list');
              onClose();
            }}
            className="rounded-lg border border-[#142328]/16 bg-[#F5F1E8] px-2.5 py-1 text-xs font-medium text-[#142328]"
          >
            Switch to List View
          </button>
          <button
            type="button"
            onClick={() => {
              onSwitchZoom('studio3d');
              onClose();
            }}
            className="rounded-lg border border-[#142328]/16 bg-[#F5F1E8] px-2.5 py-1 text-xs font-medium text-[#006456]"
          >
            Open 3D Studio
          </button>
          <button
            type="button"
            onClick={() => {
              onSwitchZoom('ailab');
              onClose();
            }}
            className="rounded-lg border border-[#142328]/16 bg-[#F5F1E8] px-2.5 py-1 text-xs font-medium text-[#006456]"
          >
            Open AI & Media Lab
          </button>
        </div>

        <div className="mt-3 max-h-64 space-y-3 overflow-y-auto">
          {error && <p className="text-xs font-medium text-[#8A460C]">{error}</p>}
          {semanticMatches.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-[#006456]">Semantic Matches (gemini-embedding-2)</p>
              {semanticMatches.map((m) => (
                <div key={m.id} className="mt-1 flex items-center justify-between rounded-lg bg-[#E2F1EE] px-3 py-2 text-xs">
                  <span className="font-semibold text-[#142328]">{m.title}</span>
                  <span className="font-mono-tabular text-[#006456]">{(m.similarity * 100).toFixed(0)}%</span>
                </div>
              ))}
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-[#46575D]">Contacts in {officeName}</p>
            {results.contacts.length === 0 ? (
              <p className="mt-1 text-xs text-[#46575D]">No matching contacts in {officeName}.</p>
            ) : (
              results.contacts.map((c) => (
                <div key={c.id} className="mt-1 flex items-center justify-between rounded-lg bg-[#F5F1E8] px-3 py-2 text-xs">
                  <span className="font-semibold text-[#142328]">{c.name}</span>
                  <span className="font-mono-tabular text-[#46575D]">{c.email}</span>
                </div>
              ))
            )}
          </div>
          <div>
            <p className="text-xs font-semibold text-[#46575D]">Tasks in {officeName}</p>
            {results.tasks.length === 0 ? (
              <p className="mt-1 text-xs text-[#46575D]">No matching tasks in {officeName}.</p>
            ) : (
              results.tasks.map((tk) => (
                <div key={tk.id} className="mt-1 flex items-center justify-between rounded-lg bg-[#F5F1E8] px-3 py-2 text-xs">
                  <span className="text-[#142328]">{tk.title}</span>
                  <span className="font-mono-tabular text-[#006456]">{tk.status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

