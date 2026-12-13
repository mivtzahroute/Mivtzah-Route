import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Check, DollarSign, Pencil, RotateCcw, Search, Type, X } from 'lucide-react';

export interface RegisteredEditableField {
  key: string;
  kind: 'text' | 'price';
  defaultValue: string | number;
  multiline?: boolean;
  prefix?: string;
  suffix?: string;
}

interface ActiveEditorState {
  kind: 'text' | 'price';
  key: string;
  defaultValue: string | number;
  multiline?: boolean;
  rect: { top: number; left: number; width: number; bottom: number };
}

interface AdminEditContextValue {
  isAdmin: boolean;
  editMode: boolean;
  textOverrides: Record<string, string>;
  priceOverrides: Record<string, number>;
  getText: (key: string, fallback: string) => string;
  getPrice: (key: string, fallbackUsd: number) => number;
  onSaveTextOverride: (key: string, value: string) => Promise<void>;
  onSavePriceOverride: (key: string, valueUsd: number | null) => Promise<void>;
  registerField: (field: RegisteredEditableField) => void;
  unregisterField: (key: string) => void;
  openEditor: (editor: ActiveEditorState) => void;
  getRegisteredFields: () => RegisteredEditableField[];
}

const noop = async () => {};

const AdminEditContext = createContext<AdminEditContextValue>({
  isAdmin: false,
  editMode: false,
  textOverrides: {},
  priceOverrides: {},
  getText: (_k, fallback) => fallback,
  getPrice: (_k, fallbackUsd) => fallbackUsd,
  onSaveTextOverride: noop,
  onSavePriceOverride: noop,
  registerField: () => {},
  unregisterField: () => {},
  openEditor: () => {},
  getRegisteredFields: () => [],
});

export interface AdminEditProviderInput {
  isAdmin: boolean;
  editMode: boolean;
  textOverrides: Record<string, string>;
  priceOverrides: Record<string, number>;
  getText: (key: string, fallback: string) => string;
  getPrice: (key: string, fallbackUsd: number) => number;
  onSaveTextOverride: (key: string, value: string) => Promise<void>;
  onSavePriceOverride: (key: string, valueUsd: number | null) => Promise<void>;
}

export function AdminEditProvider({
  value,
  children,
}: {
  value: AdminEditProviderInput;
  children: React.ReactNode;
}) {
  const fieldsRef = useRef<Map<string, RegisteredEditableField>>(new Map());
  const [activeEditor, setActiveEditor] = useState<ActiveEditorState | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [saving, setSaving] = useState(false);

  const registerField = useCallback((field: RegisteredEditableField) => {
    fieldsRef.current.set(field.key, field);
  }, []);

  const unregisterField = useCallback((key: string) => {
    fieldsRef.current.delete(key);
  }, []);

  const getRegisteredFields = useCallback(
    () => Array.from(fieldsRef.current.values()),
    []
  );

  const openEditor = useCallback(
    (editor: ActiveEditorState) => {
      const initial =
        editor.kind === 'text'
          ? value.getText(editor.key, String(editor.defaultValue))
          : String(value.getPrice(editor.key, Number(editor.defaultValue)));
      setDraftValue(initial);
      setActiveEditor(editor);
    },
    [value]
  );

  // Close popover if editMode turns off
  useEffect(() => {
    if (!value.editMode || !value.isAdmin) {
      setActiveEditor(null);
    }
  }, [value.editMode, value.isAdmin]);

  const contextValue = useMemo<AdminEditContextValue>(
    () => ({
      ...value,
      registerField,
      unregisterField,
      openEditor,
      getRegisteredFields,
    }),
    [value, registerField, unregisterField, openEditor, getRegisteredFields]
  );

  async function handleSavePopover() {
    if (!activeEditor || saving) return;
    setSaving(true);
    try {
      if (activeEditor.kind === 'text') {
        await value.onSaveTextOverride(activeEditor.key, draftValue);
      } else {
        const num = Math.max(0, Number(draftValue || 0));
        await value.onSavePriceOverride(
          activeEditor.key,
          Number.isFinite(num) ? Math.round(num * 100) / 100 : 0
        );
      }
      setActiveEditor(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPopover() {
    if (!activeEditor || saving) return;
    setSaving(true);
    try {
      if (activeEditor.kind === 'text') {
        await value.onSaveTextOverride(activeEditor.key, '');
      } else {
        await value.onSavePriceOverride(activeEditor.key, null);
      }
      setActiveEditor(null);
    } finally {
      setSaving(false);
    }
  }

  // Clamp floating popover inside viewport cleanly
  const popoverStyle = useMemo(() => {
    if (!activeEditor || typeof window === 'undefined') {
      return { top: 80, left: 24 };
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(340, vw - 24);
    const left = Math.max(12, Math.min(activeEditor.rect.left, vw - width - 12));
    const preferBelow = activeEditor.rect.bottom + 170 < vh;
    const top = preferBelow
      ? Math.max(12, activeEditor.rect.bottom + 8)
      : Math.max(12, activeEditor.rect.top - 165);
    return { top, left, width };
  }, [activeEditor]);

  return (
    <AdminEditContext.Provider value={contextValue}>
      {children}

      {/* Global Floating Editor Popover — safe outside buttons, cards, and dark sidebars */}
      {value.isAdmin && value.editMode && activeEditor && (
        <>
          <div
            className="fixed inset-0 z-[75] bg-slate-950/15"
            onClick={() => setActiveEditor(null)}
          />
          <div
            role="dialog"
            aria-label={`Edit ${activeEditor.key}`}
            style={popoverStyle}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[80] rounded-xl border-2 border-amber-400 bg-white p-3.5 text-xs text-slate-900 shadow-2xl space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {activeEditor.kind === 'price' ? (
                  <DollarSign className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                ) : (
                  <Type className="h-3.5 w-3.5 text-indigo-700 shrink-0" aria-hidden="true" />
                )}
                <span className="font-mono text-[10px] font-semibold text-slate-500 truncate">
                  {activeEditor.key}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveEditor(null)}
                aria-label="Close editor"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {activeEditor.kind === 'price' ? (
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-sm font-bold text-slate-500">$</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  autoFocus
                  value={draftValue}
                  onChange={(e) => setDraftValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSavePopover();
                    } else if (e.key === 'Escape') {
                      setActiveEditor(null);
                    }
                  }}
                  className="w-full min-h-[36px] rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-[#0D7A6B] focus:outline-none"
                />
              </div>
            ) : activeEditor.multiline ? (
              <textarea
                rows={3}
                autoFocus
                value={draftValue}
                onChange={(e) => setDraftValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setActiveEditor(null);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0D7A6B] focus:outline-none"
              />
            ) : (
              <input
                type="text"
                autoFocus
                value={draftValue}
                onChange={(e) => setDraftValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSavePopover();
                  } else if (e.key === 'Escape') {
                    setActiveEditor(null);
                  }
                }}
                className="w-full min-h-[36px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-[#0D7A6B] focus:outline-none"
              />
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleResetPopover()}
                className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Default</span>
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setActiveEditor(null)}
                  className="min-h-[32px] rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSavePopover()}
                  className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-[#0D7A6B] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{saving ? 'Saving...' : 'Save Live'}</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </AdminEditContext.Provider>
  );
}

export function useAdminEdit() {
  return useContext(AdminEditContext);
}

export function EditableText({
  textKey,
  defaultText,
  className = '',
  multiline = false,
}: {
  textKey: string;
  defaultText: string;
  className?: string;
  multiline?: boolean;
}) {
  const {
    isAdmin,
    editMode,
    getText,
    registerField,
    unregisterField,
    openEditor,
  } = useAdminEdit();
  const displayValue = getText(textKey, defaultText);

  useEffect(() => {
    if (!isAdmin || !editMode) return;
    registerField({
      key: textKey,
      kind: 'text',
      defaultValue: defaultText,
      multiline,
    });
    return () => unregisterField(textKey);
  }, [isAdmin, editMode, textKey, defaultText, multiline, registerField, unregisterField]);

  if (!isAdmin || !editMode) {
    return <span className={className}>{displayValue}</span>;
  }

  return (
    <span
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        openEditor({
          kind: 'text',
          key: textKey,
          defaultValue: defaultText,
          multiline,
          rect: {
            top: rect.top,
            left: rect.left,
            width: rect.width,
            bottom: rect.bottom,
          },
        });
      }}
      title={`Click to edit "${textKey}" (Admin Edit Mode)`}
      className={`group inline-flex items-center gap-1 rounded px-1 -mx-0.5 border border-dashed border-amber-400/90 bg-amber-400/15 hover:bg-amber-400/30 cursor-pointer transition-colors ${className}`}
    >
      <span>{displayValue}</span>
      <Pencil
        className="h-2.5 w-2.5 shrink-0 text-amber-500 opacity-85 group-hover:opacity-100"
        aria-hidden="true"
      />
    </span>
  );
}

export function EditablePrice({
  priceKey,
  defaultUsd,
  prefix = '$',
  suffix = '',
  className = '',
}: {
  priceKey: string;
  defaultUsd: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const {
    isAdmin,
    editMode,
    getPrice,
    registerField,
    unregisterField,
    openEditor,
  } = useAdminEdit();
  const displayPrice = getPrice(priceKey, defaultUsd);

  useEffect(() => {
    if (!isAdmin || !editMode) return;
    registerField({
      key: priceKey,
      kind: 'price',
      defaultValue: defaultUsd,
      prefix,
      suffix,
    });
    return () => unregisterField(priceKey);
  }, [isAdmin, editMode, priceKey, defaultUsd, prefix, suffix, registerField, unregisterField]);

  const formatted = `${prefix}${
    displayPrice % 1 === 0 ? displayPrice.toFixed(0) : displayPrice.toFixed(2)
  }${suffix}`;

  if (!isAdmin || !editMode) {
    return <span className={className}>{formatted}</span>;
  }

  return (
    <span
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        openEditor({
          kind: 'price',
          key: priceKey,
          defaultValue: defaultUsd,
          rect: {
            top: rect.top,
            left: rect.left,
            width: rect.width,
            bottom: rect.bottom,
          },
        });
      }}
      title={`Click to edit price "${priceKey}" (Admin Edit Mode)`}
      className={`group inline-flex items-center gap-1 rounded px-1.5 py-0.5 border border-dashed border-amber-500 bg-amber-300/25 hover:bg-amber-300/45 cursor-pointer transition-colors ${className}`}
    >
      <span>{formatted}</span>
      <Pencil className="h-3 w-3 shrink-0 text-amber-700" aria-hidden="true" />
    </span>
  );
}

export function AdminPageFieldsDrawer({
  open,
  pageTitle,
  onClose,
}: {
  open: boolean;
  pageTitle: string;
  onClose: () => void;
}) {
  const {
    textOverrides,
    priceOverrides,
    getRegisteredFields,
    onSaveTextOverride,
    onSavePriceOverride,
  } = useAdminEdit();

  const [filter, setFilter] = useState('');
  const [tab, setTab] = useState<'page' | 'overrides'>('page');
  const [textDrafts, setTextDrafts] = useState<Record<string, string>>({});
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (!open) return null;

  const mountedFields = getRegisteredFields();
  const q = filter.trim().toLowerCase();

  const priceFields = mountedFields.filter(
    (f) =>
      f.kind === 'price' &&
      (!q || f.key.toLowerCase().includes(q) || String(f.defaultValue).includes(q))
  );
  const textFields = mountedFields.filter(
    (f) =>
      f.kind === 'text' &&
      (!q ||
        f.key.toLowerCase().includes(q) ||
        String(f.defaultValue).toLowerCase().includes(q) ||
        (textOverrides[f.key] || '').toLowerCase().includes(q))
  );

  const savedTextEntries = Object.entries(textOverrides).filter(
    ([k, v]) => !q || k.toLowerCase().includes(q) || v.toLowerCase().includes(q)
  );
  const savedPriceEntries = Object.entries(priceOverrides).filter(
    ([k, v]) => !q || k.toLowerCase().includes(q) || String(v).includes(q)
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-slate-950/35 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit all texts and prices on this page"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl border-l border-slate-200"
      >
        <div className="flex items-center justify-between bg-[#005147] px-5 py-4 text-white">
          <div>
            <h2 className="font-display text-sm font-bold">
              Edit Texts &amp; Prices — {pageTitle}
            </h2>
            <p className="text-[11px] text-teal-100">
              {mountedFields.length} editable items detected on this screen.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close texts and prices drawer"
            className="rounded-lg p-1.5 text-teal-100 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('page')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                tab === 'page'
                  ? 'bg-[#0D7A6B] text-white'
                  : 'border border-slate-200 bg-white text-slate-700'
              }`}
            >
              On This Page ({mountedFields.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('overrides')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                tab === 'overrides'
                  ? 'bg-[#0D7A6B] text-white'
                  : 'border border-slate-200 bg-white text-slate-700'
              }`}
            >
              All Saved Overrides (
              {Object.keys(textOverrides).length + Object.keys(priceOverrides).length})
            </button>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search text, label, or key..."
              className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {tab === 'page' ? (
            <>
              {priceFields.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                    <DollarSign className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Prices on This Page ({priceFields.length})</span>
                  </h3>
                  <div className="space-y-2">
                    {priceFields.map((f) => {
                      const currentVal =
                        typeof priceOverrides[f.key] === 'number'
                          ? priceOverrides[f.key]
                          : Number(f.defaultValue);
                      const draft = priceDrafts[f.key] ?? String(currentVal);
                      const hasOverride = typeof priceOverrides[f.key] === 'number';
                      return (
                        <div
                          key={f.key}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="font-mono font-semibold text-slate-500">{f.key}</span>
                            {hasOverride && (
                              <button
                                type="button"
                                onClick={async () => {
                                  setBusyKey(f.key);
                                  try {
                                    await onSavePriceOverride(f.key, null);
                                    setPriceDrafts((p) => {
                                      const n = { ...p };
                                      delete n[f.key];
                                      return n;
                                    });
                                  } finally {
                                    setBusyKey(null);
                                  }
                                }}
                                className="text-amber-700 hover:underline cursor-pointer"
                              >
                                Reset (${f.defaultValue})
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-slate-500">$</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={draft}
                              onChange={(e) =>
                                setPriceDrafts((p) => ({ ...p, [f.key]: e.target.value }))
                              }
                              className="flex-1 min-h-[32px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 tabular-nums"
                            />
                            <button
                              type="button"
                              disabled={busyKey === f.key}
                              onClick={async () => {
                                setBusyKey(f.key);
                                try {
                                  const num = Math.max(0, Number(draft || 0));
                                  await onSavePriceOverride(f.key, num);
                                } finally {
                                  setBusyKey(null);
                                }
                              }}
                              className="min-h-[32px] rounded-lg bg-[#0D7A6B] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
                            >
                              {busyKey === f.key ? '...' : 'Save'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-800">
                  <Type className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Texts on This Page ({textFields.length})</span>
                </h3>
                {textFields.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                    No matching editable texts on this screen.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {textFields.map((f) => {
                      const currentText = textOverrides[f.key] ?? String(f.defaultValue);
                      const draft = textDrafts[f.key] ?? currentText;
                      const hasOverride = f.key in textOverrides;
                      return (
                        <div
                          key={f.key}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="font-mono font-semibold text-slate-500 truncate">
                              {f.key}
                            </span>
                            {hasOverride && (
                              <button
                                type="button"
                                onClick={async () => {
                                  setBusyKey(f.key);
                                  try {
                                    await onSaveTextOverride(f.key, '');
                                    setTextDrafts((p) => {
                                      const n = { ...p };
                                      delete n[f.key];
                                      return n;
                                    });
                                  } finally {
                                    setBusyKey(null);
                                  }
                                }}
                                className="text-amber-700 hover:underline shrink-0 cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                          <div className="flex items-start gap-2">
                            {f.multiline ? (
                              <textarea
                                rows={2}
                                value={draft}
                                onChange={(e) =>
                                  setTextDrafts((p) => ({ ...p, [f.key]: e.target.value }))
                                }
                                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                              />
                            ) : (
                              <input
                                type="text"
                                value={draft}
                                onChange={(e) =>
                                  setTextDrafts((p) => ({ ...p, [f.key]: e.target.value }))
                                }
                                className="flex-1 min-h-[32px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                              />
                            )}
                            <button
                              type="button"
                              disabled={busyKey === f.key}
                              onClick={async () => {
                                setBusyKey(f.key);
                                try {
                                  await onSaveTextOverride(f.key, draft);
                                } finally {
                                  setBusyKey(null);
                                }
                              }}
                              className="min-h-[32px] rounded-lg bg-[#0D7A6B] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 shrink-0 cursor-pointer"
                            >
                              {busyKey === f.key ? '...' : 'Save'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          ) : (
            <div className="space-y-4">
              {savedPriceEntries.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    Saved Price Overrides ({savedPriceEntries.length})
                  </h3>
                  {savedPriceEntries.map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span className="font-mono text-[11px] text-slate-600 truncate">{k}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-bold text-slate-900">${v}</span>
                        <button
                          type="button"
                          onClick={() => void onSavePriceOverride(k, null)}
                          className="text-[11px] font-medium text-rose-700 hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {savedTextEntries.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                    Saved Text Overrides ({savedTextEntries.length})
                  </h3>
                  {savedTextEntries.map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] text-slate-500 truncate">{k}</p>
                        <p className="font-medium text-slate-900 truncate">{v}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onSaveTextOverride(k, '')}
                        className="text-[11px] font-medium text-rose-700 hover:underline shrink-0 cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {savedPriceEntries.length === 0 && savedTextEntries.length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                  No custom overrides saved yet. Click any highlighted text or price, or edit an item in the On This Page tab.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
