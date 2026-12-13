import { FormEvent, useMemo, useState } from 'react';
import { Volunteer } from '../types/app';
import { autoDivideLocations } from '../lib/mapsHelpers';
import { Split, Users, X } from 'lucide-react';

export interface AutoDivideItem {
  id: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
}

interface AutoDivideModalProps<T extends AutoDivideItem> {
  sourceLabel: string;
  defaultPrefix: string;
  items: T[];
  volunteers: Volunteer[];
  onConfirm: (payload: {
    groups: T[][];
    routePrefix: string;
    assignedVolunteers: Array<Volunteer | null>;
  }) => Promise<void>;
  onClose: () => void;
}

export function AutoDivideModal<T extends AutoDivideItem>({
  sourceLabel,
  defaultPrefix,
  items,
  volunteers,
  onConfirm,
  onClose,
}: AutoDivideModalProps<T>) {
  const activeVolunteers = useMemo(() => volunteers.filter((v) => v.active), [volunteers]);

  const [divideMode, setDivideMode] = useState<'by_routes' | 'by_max_stops'>('by_routes');
  const [routeCount, setRouteCount] = useState<string>(
    String(Math.min(items.length, Math.max(2, activeVolunteers.length || 2)))
  );
  const [maxStopsPerRoute, setMaxStopsPerRoute] = useState<string>('10');
  const [routePrefix, setRoutePrefix] = useState<string>(defaultPrefix || 'Zone Route');
  const [autoAssignVolunteers, setAutoAssignVolunteers] = useState<boolean>(
    activeVolunteers.length > 0
  );
  const [busy, setBusy] = useState(false);

  const requestedGroups = useMemo(() => {
    if (items.length <= 1) return 1;
    if (divideMode === 'by_routes') {
      return Math.max(2, Math.min(items.length, Math.round(Number(routeCount) || 2)));
    }
    const maxPer = Math.max(1, Math.round(Number(maxStopsPerRoute) || 10));
    return Math.max(1, Math.ceil(items.length / maxPer));
  }, [divideMode, routeCount, maxStopsPerRoute, items.length]);

  const previewGroups = useMemo(
    () => autoDivideLocations(items, requestedGroups),
    [items, requestedGroups]
  );

  const assignedVolunteersPreview = useMemo(() => {
    return previewGroups.map((_, idx) => {
      if (!autoAssignVolunteers || activeVolunteers.length === 0) return null;
      return activeVolunteers[idx % activeVolunteers.length];
    });
  }, [previewGroups, autoAssignVolunteers, activeVolunteers]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (previewGroups.length < 2) return;
    setBusy(true);
    try {
      await onConfirm({
        groups: previewGroups,
        routePrefix: routePrefix.trim() || defaultPrefix || 'Zone Route',
        assignedVolunteers: assignedVolunteersPreview,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px] overflow-y-auto">
      <div className="my-8 w-full max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Split className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Geographic Auto-Divide</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-semibold text-slate-900">
              Split {items.length} Stops into Balanced Neighborhood Routes
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Source: {sourceLabel}. Clusters nearby addresses together and orders each split route for minimal travel.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close auto-divide modal"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Division Strategy */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setDivideMode('by_routes')}
              className={`rounded-md border p-3 text-left transition-colors cursor-pointer ${
                divideMode === 'by_routes'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <span className="block text-xs font-semibold">Split into N Routes</span>
              <span
                className={`block text-[11px] mt-0.5 ${
                  divideMode === 'by_routes' ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                Best when you know how many cars or volunteers are heading out
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDivideMode('by_max_stops')}
              className={`rounded-md border p-3 text-left transition-colors cursor-pointer ${
                divideMode === 'by_max_stops'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <span className="block text-xs font-semibold">Max Stops per Route</span>
              <span
                className={`block text-[11px] mt-0.5 ${
                  divideMode === 'by_max_stops' ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                Automatically creates as many routes as needed under your stop cap
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {divideMode === 'by_routes' ? (
              <div>
                <label htmlFor="divide-count" className="block text-xs font-medium text-slate-700 mb-1">
                  Number of Routes (2 to {Math.max(2, items.length)})
                </label>
                <input
                  id="divide-count"
                  type="number"
                  min={2}
                  max={Math.max(2, items.length)}
                  value={routeCount}
                  onChange={(e) => setRouteCount(e.target.value)}
                  className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="divide-max-stops" className="block text-xs font-medium text-slate-700 mb-1">
                  Max Stops per Route
                </label>
                <input
                  id="divide-max-stops"
                  type="number"
                  min={1}
                  max={100}
                  value={maxStopsPerRoute}
                  onChange={(e) => setMaxStopsPerRoute(e.target.value)}
                  className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums"
                />
              </div>
            )}

            <div>
              <label htmlFor="divide-prefix" className="block text-xs font-medium text-slate-700 mb-1">
                Route Name Prefix
              </label>
              <input
                id="divide-prefix"
                type="text"
                required
                value={routePrefix}
                onChange={(e) => setRoutePrefix(e.target.value)}
                placeholder="e.g. Friday Afternoon"
                className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          {activeVolunteers.length > 0 && (
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoAssignVolunteers}
                onChange={(e) => setAutoAssignVolunteers(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <Users className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>
                Auto-assign active volunteers across divided routes ({activeVolunteers.length} active)
              </span>
            </label>
          )}

          {/* Live Cluster Preview */}
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">
                Preview: {previewGroups.length} Balanced Routes
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {items.length} total stops
              </span>
            </div>

            {previewGroups.length < 2 ? (
              <p className="text-xs text-amber-800">
                Adjust the max stops cap or route count to split into at least 2 routes.
              </p>
            ) : (
              <ul className="max-h-48 overflow-y-auto space-y-1.5">
                {previewGroups.map((grp, idx) => {
                  const vol = assignedVolunteersPreview[idx];
                  const sampleNames = grp
                    .slice(0, 3)
                    .map((g) => g.label)
                    .join(', ');
                  return (
                    <li
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-slate-900">
                          {routePrefix.trim() || 'Zone Route'} · Part {idx + 1}
                        </span>
                        <span className="ml-2 text-[11px] text-slate-500 truncate">
                          {sampleNames}
                          {grp.length > 3 ? ` +${grp.length - 3} more` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums shrink-0">
                        {vol && <span className="font-sans text-sky-700 font-medium">{vol.name}</span>}
                        <strong className="text-slate-900">{grp.length} stops</strong>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="min-h-[40px] rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || previewGroups.length < 2}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Split className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {busy ? 'Dividing...' : `Divide into ${previewGroups.length} Routes`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
