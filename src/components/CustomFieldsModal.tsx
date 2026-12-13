import { FormEvent, useMemo, useState } from 'react';
import {
  ProjectFieldDefinition,
  ProjectFieldInputType,
  RoutePlan,
} from '../types/app';
import {
  Check,
  Hash,
  ListChecks,
  Plus,
  Route as RouteIcon,
  SlidersHorizontal,
  ToggleLeft,
  Trash2,
  Type,
  X,
} from 'lucide-react';

interface CustomFieldsModalProps {
  accountFields: ProjectFieldDefinition[];
  routes: RoutePlan[];
  activeRoute: RoutePlan | null;
  onSaveAccountFields: (fields: ProjectFieldDefinition[]) => Promise<void>;
  onAssignFieldsToRoute: (
    routeId: string,
    fields: ProjectFieldDefinition[]
  ) => Promise<void>;
  onClose: () => void;
}

const STARTER_FIELD_TEMPLATES: Array<Omit<ProjectFieldDefinition, 'id'>> = [
  { label: 'Put on Tefillin', type: 'boolean' },
  { label: 'Shabbat Candles Given', type: 'boolean' },
  { label: 'Boxes / Items Given', type: 'number' },
  { label: 'Mezuzah Checked', type: 'boolean' },
  { label: 'Follow-Up Needed', type: 'boolean' },
  {
    label: 'Interest Level',
    type: 'select',
    options: ['Very Interested', 'Maybe Later', 'Not Interested'],
  },
];

const TYPE_META: Record<
  ProjectFieldInputType,
  { label: string; hint: string }
> = {
  boolean: { label: 'Yes / No Tap', hint: '1-tap Yes or No buttons' },
  select: { label: 'Quick Choices', hint: '1-tap option buttons' },
  number: { label: 'Counter / #', hint: '- / + number stepper' },
  text: { label: 'Short Text', hint: 'Quick note or text input' },
};

function makeFieldId(): string {
  return `fld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function TypeIcon({ type }: { type: ProjectFieldInputType }) {
  if (type === 'boolean') return <ToggleLeft className="h-3.5 w-3.5" aria-hidden="true" />;
  if (type === 'number') return <Hash className="h-3.5 w-3.5" aria-hidden="true" />;
  if (type === 'select') return <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />;
  return <Type className="h-3.5 w-3.5" aria-hidden="true" />;
}

export function CustomFieldsModal({
  accountFields,
  routes,
  activeRoute,
  onSaveAccountFields,
  onAssignFieldsToRoute,
  onClose,
}: CustomFieldsModalProps) {
  const [tab, setTab] = useState<'assign' | 'account'>(
    activeRoute || routes.length > 0 ? 'assign' : 'account'
  );
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    activeRoute?.id || routes[0]?.id || ''
  );

  // Local editable copy of account fields
  const [localAccountFields, setLocalAccountFields] =
    useState<ProjectFieldDefinition[]>(accountFields);

  // New field creator form state
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<ProjectFieldInputType>('boolean');
  const [newOptionsText, setNewOptionsText] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? activeRoute ?? null,
    [routes, selectedRouteId, activeRoute]
  );

  // Map routeId -> selected field IDs so user can toggle across multiple routes smoothly
  const [routeFieldIdsMap, setRouteFieldIdsMap] = useState<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    routes.forEach((r) => {
      map[r.id] = (r.customCheckInFields || []).map((f) => f.id);
    });
    return map;
  });

  // Include any fields that exist on routes even if not yet in account library
  const allAvailableFields = useMemo(() => {
    const byId = new Map<string, ProjectFieldDefinition>();
    localAccountFields.forEach((f) => byId.set(f.id, f));
    routes.forEach((r) => {
      (r.customCheckInFields || []).forEach((f) => {
        if (!byId.has(f.id)) byId.set(f.id, f);
      });
    });
    return Array.from(byId.values());
  }, [localAccountFields, routes]);

  const activeAssignedIds = useMemo(
    () => (selectedRoute ? routeFieldIdsMap[selectedRoute.id] ?? [] : []),
    [selectedRoute, routeFieldIdsMap]
  );

  async function handleAddField(e: FormEvent, alsoAssignToSelectedRoute: boolean) {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) return;
    if (localAccountFields.length >= 24) return;

    const parsedOptions =
      newType === 'select'
        ? newOptionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    const created: ProjectFieldDefinition = {
      id: makeFieldId(),
      label: label.slice(0, 64),
      type: newType,
      ...(parsedOptions && parsedOptions.length > 0 ? { options: parsedOptions } : {}),
    };

    const nextAccount = [...localAccountFields, created];
    setLocalAccountFields(nextAccount);
    setNewLabel('');
    setNewOptionsText('');

    setSaving(true);
    try {
      await onSaveAccountFields(nextAccount);
      if (alsoAssignToSelectedRoute && selectedRoute) {
        const nextIds = [...activeAssignedIds, created.id];
        setRouteFieldIdsMap((prev) => ({ ...prev, [selectedRoute.id]: nextIds }));
        const nextRouteFields = nextIds
          .map((id) => nextAccount.find((f) => f.id === id) || allAvailableFields.find((f) => f.id === id))
          .filter((f): f is ProjectFieldDefinition => Boolean(f));
        await onAssignFieldsToRoute(selectedRoute.id, nextRouteFields);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickAddStarter(tpl: Omit<ProjectFieldDefinition, 'id'>) {
    if (localAccountFields.some((f) => f.label.toLowerCase() === tpl.label.toLowerCase())) {
      return;
    }
    if (localAccountFields.length >= 24) return;
    const created: ProjectFieldDefinition = {
      id: makeFieldId(),
      ...tpl,
    };
    const nextAccount = [...localAccountFields, created];
    setLocalAccountFields(nextAccount);
    setSaving(true);
    try {
      await onSaveAccountFields(nextAccount);
      if (tab === 'assign' && selectedRoute) {
        const nextIds = [...activeAssignedIds, created.id];
        setRouteFieldIdsMap((prev) => ({ ...prev, [selectedRoute.id]: nextIds }));
        const nextRouteFields = nextIds
          .map((id) => nextAccount.find((f) => f.id === id) || allAvailableFields.find((f) => f.id === id))
          .filter((f): f is ProjectFieldDefinition => Boolean(f));
        await onAssignFieldsToRoute(selectedRoute.id, nextRouteFields);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccountField(fieldId: string) {
    const nextAccount = localAccountFields.filter((f) => f.id !== fieldId);
    setLocalAccountFields(nextAccount);
    setSaving(true);
    try {
      await onSaveAccountFields(nextAccount);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleFieldOnRoute(field: ProjectFieldDefinition) {
    if (!selectedRoute) return;
    const exists = activeAssignedIds.includes(field.id);
    const nextIds = exists
      ? activeAssignedIds.filter((id) => id !== field.id)
      : [...activeAssignedIds, field.id];

    setRouteFieldIdsMap((prev) => ({ ...prev, [selectedRoute.id]: nextIds }));
    const nextRouteFields = nextIds
      .map((id) => allAvailableFields.find((f) => f.id === id))
      .filter((f): f is ProjectFieldDefinition => Boolean(f));

    setSaving(true);
    try {
      await onAssignFieldsToRoute(selectedRoute.id, nextRouteFields);
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkRouteAssign(assignAll: boolean) {
    if (!selectedRoute) return;
    const nextFields = assignAll ? localAccountFields.slice(0, 16) : [];
    const nextIds = nextFields.map((f) => f.id);
    setRouteFieldIdsMap((prev) => ({ ...prev, [selectedRoute.id]: nextIds }));
    setSaving(true);
    try {
      await onAssignFieldsToRoute(selectedRoute.id, nextFields);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px] overflow-y-auto">
      <div className="my-6 w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-700 text-white">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Custom Check-In Fields
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Create reusable check-in fields for your account and assign different fields to each route.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom check-in fields"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 bg-white px-6">
          <button
            type="button"
            onClick={() => setTab('assign')}
            className={`px-4 py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'assign'
                ? 'border-indigo-700 text-indigo-800'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Assign to Routes
          </button>
          <button
            type="button"
            onClick={() => setTab('account')}
            className={`px-4 py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'account'
                ? 'border-indigo-700 text-indigo-800'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            My Account Fields ({localAccountFields.length})
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[72vh] overflow-y-auto">
          {tab === 'assign' && (
            <>
              {routes.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Create a route first to assign custom check-in fields to it. You can still build your account field library in the <strong>My Account Fields</strong> tab.
                </div>
              ) : (
                <>
                  {/* Route Picker */}
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="assign-route-select"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-950"
                      >
                        <RouteIcon className="h-3.5 w-3.5 text-indigo-700" aria-hidden="true" />
                        <span>Choose Route to Customize</span>
                      </label>
                      <span className="font-mono text-[11px] font-medium text-indigo-800 tabular-nums">
                        {activeAssignedIds.length} field{activeAssignedIds.length === 1 ? '' : 's'} assigned
                      </span>
                    </div>
                    <select
                      id="assign-route-select"
                      value={selectedRoute?.id || ''}
                      onChange={(e) => setSelectedRouteId(e.target.value)}
                      className="w-full min-h-[38px] rounded-md border border-indigo-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
                    >
                      {routes.map((r) => {
                        const count = (routeFieldIdsMap[r.id] ?? []).length;
                        return (
                          <option key={r.id} value={r.id}>
                            {r.title} ({count} custom field{count === 1 ? '' : 's'})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Checklist of Account Fields */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-900">
                        Tap fields to show during check-in on "{selectedRoute?.title}"
                      </h3>
                      {localAccountFields.length > 0 && (
                        <div className="flex items-center gap-2 text-[11px]">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleBulkRouteAssign(true)}
                            className="font-medium text-indigo-700 hover:underline cursor-pointer"
                          >
                            Select All
                          </button>
                          <span className="text-slate-300">·</span>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleBulkRouteAssign(false)}
                            className="font-medium text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                          >
                            Clear Route
                          </button>
                        </div>
                      )}
                    </div>

                    {allAvailableFields.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-600">
                        No account fields yet. Tap a quick template below or add your own!
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {allAvailableFields.map((field) => {
                          const assigned = activeAssignedIds.includes(field.id);
                          return (
                            <button
                              key={field.id}
                              type="button"
                              disabled={saving}
                              onClick={() => void handleToggleFieldOnRoute(field)}
                              className={`flex items-center justify-between gap-2.5 rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                                assigned
                                  ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">{field.label}</p>
                                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500">
                                  <TypeIcon type={field.type} />
                                  <span>{TYPE_META[field.type].label}</span>
                                  {field.options && field.options.length > 0 && (
                                    <span className="truncate">
                                      ({field.options.join(', ')})
                                    </span>
                                  )}
                                </p>
                              </div>
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                  assigned
                                    ? 'border-indigo-700 bg-indigo-700 text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {assigned && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {tab === 'account' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900">
                  Saved on Your Account (Reusable Across Any Route)
                </h3>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {localAccountFields.length}/24
                </span>
              </div>

              {localAccountFields.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-600">
                  Create your first custom check-in field below, or tap a 1-click starter template.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  {localAccountFields.map((field) => {
                    const usedRoutesCount = routes.filter((r) =>
                      (routeFieldIdsMap[r.id] ?? []).includes(field.id)
                    ).length;
                    return (
                      <li
                        key={field.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {field.label}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <TypeIcon type={field.type} />
                              {TYPE_META[field.type].label}
                            </span>
                            {field.options && field.options.length > 0 && (
                              <span>· Choices: {field.options.join(', ')}</span>
                            )}
                            <span>
                              · Assigned to {usedRoutesCount}{' '}
                              {usedRoutesCount === 1 ? 'route' : 'routes'}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDeleteAccountField(field.id)}
                          aria-label={`Delete field ${field.label}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* Quick 1-Click Starter Templates */}
          <div className="space-y-2 border-t border-slate-200 pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Quick Add Common Fields
            </p>
            <div className="flex flex-wrap gap-1.5">
              {STARTER_FIELD_TEMPLATES.map((tpl) => {
                const alreadyAdded = localAccountFields.some(
                  (f) => f.label.toLowerCase() === tpl.label.toLowerCase()
                );
                return (
                  <button
                    key={tpl.label}
                    type="button"
                    disabled={alreadyAdded || saving || localAccountFields.length >= 24}
                    onClick={() => void handleQuickAddStarter(tpl)}
                    className={`min-h-[30px] inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      alreadyAdded
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 opacity-75'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {alreadyAdded ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{tpl.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Create Brand-New Custom Field Form */}
          <form
            onSubmit={(e) => void handleAddField(e, tab === 'assign')}
            className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3"
          >
            <p className="text-xs font-semibold text-slate-900">
              {tab === 'assign' && selectedRoute
                ? `Create New Field (Saves to Account & Assigns to "${selectedRoute.title}")`
                : 'Create New Account Check-In Field'}
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <input
                type="text"
                required
                maxLength={64}
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Field name (e.g. Put on Tefillin, Matzah Boxes)"
                aria-label="New custom field name"
                className="sm:col-span-6 min-h-[36px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              />
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as ProjectFieldInputType)}
                aria-label="New custom field input type"
                className="sm:col-span-4 min-h-[36px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="boolean">Yes / No (1-Tap)</option>
                <option value="select">Quick Choices (1-Tap)</option>
                <option value="number">Counter / Number</option>
                <option value="text">Short Text</option>
              </select>
              <button
                type="submit"
                disabled={saving || !newLabel.trim() || localAccountFields.length >= 24}
                className="sm:col-span-2 min-h-[36px] inline-flex items-center justify-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            {newType === 'select' && (
              <input
                type="text"
                value={newOptionsText}
                onChange={(e) => setNewOptionsText(e.target.value)}
                placeholder="Comma-separated choices (e.g. Small, Medium, Large)"
                aria-label="Comma-separated choices for quick choice buttons"
                className="w-full min-h-[34px] rounded-md border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900"
              />
            )}
          </form>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3">
          <span className="text-[11px] text-slate-500">
            Changes save automatically to your account &amp; routes.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
