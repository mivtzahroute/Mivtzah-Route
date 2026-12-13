import { createContext, useContext, useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

interface AdminEditContextValue {
  isAdmin: boolean;
  editMode: boolean;
  textOverrides: Record<string, string>;
  priceOverrides: Record<string, number>;
  getText: (key: string, fallback: string) => string;
  getPrice: (key: string, fallbackUsd: number) => number;
  onSaveTextOverride: (key: string, value: string) => Promise<void>;
  onSavePriceOverride: (key: string, valueUsd: number) => Promise<void>;
}

const AdminEditContext = createContext<AdminEditContextValue>({
  isAdmin: false,
  editMode: false,
  textOverrides: {},
  priceOverrides: {},
  getText: (_k, fallback) => fallback,
  getPrice: (_k, fallbackUsd) => fallbackUsd,
  onSaveTextOverride: async () => {},
  onSavePriceOverride: async () => {},
});

export function AdminEditProvider({
  value,
  children,
}: {
  value: AdminEditContextValue;
  children: React.ReactNode;
}) {
  return <AdminEditContext.Provider value={value}>{children}</AdminEditContext.Provider>;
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
  const { isAdmin, editMode, getText, onSaveTextOverride } = useAdminEdit();
  const displayValue = getText(textKey, defaultText);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(displayValue);
  const [saving, setSaving] = useState(false);

  if (!isAdmin || !editMode) {
    return <span className={className}>{displayValue}</span>;
  }

  if (editing) {
    return (
      <span
        className="inline-flex flex-wrap items-center gap-1.5 rounded border border-indigo-400 bg-white px-2 py-1 text-xs font-normal text-slate-900 shadow-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {multiline ? (
          <textarea
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoFocus
            className="min-w-[220px] rounded border border-slate-300 px-2 py-1 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
          />
        ) : (
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setSaving(true);
                void onSaveTextOverride(textKey, draft).finally(() => {
                  setSaving(false);
                  setEditing(false);
                });
              } else if (e.key === 'Escape') {
                setEditing(false);
              }
            }}
            autoFocus
            className="min-w-[180px] rounded border border-slate-300 px-2 py-0.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
          />
        )}
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setSaving(true);
            void onSaveTextOverride(textKey, draft).finally(() => {
              setSaving(false);
              setEditing(false);
            });
          }}
          aria-label="Save text"
          className="inline-flex h-6 w-6 items-center justify-center rounded bg-indigo-700 text-white hover:bg-indigo-800 cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          aria-label="Cancel edit"
          className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-slate-50 text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </span>
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        setDraft(displayValue);
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setDraft(displayValue);
          setEditing(true);
        }
      }}
      title="Click to edit text (Admin Edit Mode)"
      className={`group inline-flex items-center gap-1 rounded px-1 -mx-1 border border-dashed border-amber-400 bg-amber-50/60 hover:bg-amber-100/80 cursor-pointer ${className}`}
    >
      <span>{displayValue}</span>
      <Pencil className="h-3 w-3 shrink-0 text-amber-700 opacity-75 group-hover:opacity-100" aria-hidden="true" />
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
  const { isAdmin, editMode, getPrice, onSavePriceOverride } = useAdminEdit();
  const displayPrice = getPrice(priceKey, defaultUsd);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(displayPrice));
  const [saving, setSaving] = useState(false);

  const formatted = `${prefix}${displayPrice % 1 === 0 ? displayPrice.toFixed(0) : displayPrice.toFixed(2)}${suffix}`;

  if (!isAdmin || !editMode) {
    return <span className={className}>{formatted}</span>;
  }

  if (editing) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded border border-amber-400 bg-white px-2 py-0.5 text-xs font-mono text-slate-900 shadow-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <span>$</span>
        <input
          type="number"
          min="0"
          step="1"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const num = Math.max(0, Number(draft || 0));
              setSaving(true);
              void onSavePriceOverride(priceKey, num).finally(() => {
                setSaving(false);
                setEditing(false);
              });
            } else if (e.key === 'Escape') {
              setEditing(false);
            }
          }}
          autoFocus
          className="w-16 rounded border border-slate-300 px-1.5 py-0.5 text-xs tabular-nums focus:border-indigo-600 focus:outline-none"
        />
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            const num = Math.max(0, Number(draft || 0));
            setSaving(true);
            void onSavePriceOverride(priceKey, num).finally(() => {
              setSaving(false);
              setEditing(false);
            });
          }}
          aria-label="Save price"
          className="inline-flex h-6 w-6 items-center justify-center rounded bg-indigo-700 text-white hover:bg-indigo-800 cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          aria-label="Cancel price edit"
          className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-slate-50 text-slate-600 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </span>
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        setDraft(String(displayPrice));
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setDraft(String(displayPrice));
          setEditing(true);
        }
      }}
      title="Click to edit price (Admin Edit Mode)"
      className={`group inline-flex items-center gap-1 rounded px-1.5 py-0.5 border border-dashed border-amber-400 bg-amber-50/70 hover:bg-amber-100 cursor-pointer ${className}`}
    >
      <span>{formatted}</span>
      <Pencil className="h-3 w-3 shrink-0 text-amber-700" aria-hidden="true" />
    </span>
  );
}
