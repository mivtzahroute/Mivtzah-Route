import { useEffect, useState } from 'react';
import {
  applyItemDiscountUsd,
  ItemDiscountConfig,
  PlanOverrideConfig,
  PRICING_TIERS,
  PROJECTS_ADDON_CHOICES,
  resolvePricingTier,
  STOPS_ADDON_CHOICES,
  VOLUNTEERS_ADDON_CHOICES,
  WorkspaceSettings,
} from '../types/app';
import { CheckCircle2, Percent, PlusCircle, RotateCcw, Save, Sliders, Tag } from 'lucide-react';

interface AdminPricingPlansEditorProps {
  settings: WorkspaceSettings;
  onSavePricingConfig: (updates: {
    priceOverrides: Record<string, number>;
    planOverrides: Record<string, PlanOverrideConfig>;
    itemDiscounts: Record<string, ItemDiscountConfig>;
  }) => Promise<void>;
  onClose?: () => void;
}

interface DraftPlanRow {
  id: string;
  name: string;
  priceUsd: string;
  stopsNum: string;
  stopsUnlimited: boolean;
  projectsNum: string;
  projectsUnlimited: boolean;
  volunteersNum: string;
  volunteersUnlimited: boolean;
}

interface DraftDiscountRow {
  mode: 'none' | 'percent' | 'fixed';
  value: string;
  label: string;
}

const ALL_ADDON_CHOICES = [
  ...STOPS_ADDON_CHOICES.filter((c) => c.amount > 0).map((c) => ({
    ...c,
    title: `Extra Stops (${c.label})`,
  })),
  ...VOLUNTEERS_ADDON_CHOICES.filter((c) => c.amount > 0).map((c) => ({
    ...c,
    title: `Extra Volunteers (${c.label})`,
  })),
  ...PROJECTS_ADDON_CHOICES.filter((c) => c.amount > 0).map((c) => ({
    ...c,
    title: `Extra Projects (${c.label})`,
  })),
];

function buildInitialPlans(settings: WorkspaceSettings): Record<string, DraftPlanRow> {
  const map: Record<string, DraftPlanRow> = {};
  for (const raw of PRICING_TIERS) {
    const resolved = resolvePricingTier(raw, settings.planOverrides, settings.priceOverrides);
    map[raw.id] = {
      id: raw.id,
      name: resolved.name,
      priceUsd: String(resolved.monthlyPriceUsd),
      stopsNum: String(resolved.maxStopsPerRouteNum ?? 500),
      stopsUnlimited: resolved.maxStopsPerRouteNum === null,
      projectsNum: String(resolved.maxProjectsNum ?? 50),
      projectsUnlimited: resolved.maxProjectsNum === null,
      volunteersNum: String(resolved.maxVolunteersNum ?? 100),
      volunteersUnlimited: resolved.maxVolunteersNum === null,
    };
  }
  return map;
}

function buildInitialAddonPrices(settings: WorkspaceSettings): Record<string, string> {
  const map: Record<string, string> = {};
  for (const choice of ALL_ADDON_CHOICES) {
    const val = settings.priceOverrides?.[choice.priceKey];
    map[choice.priceKey] = String(typeof val === 'number' ? val : choice.defaultPriceUsd);
  }
  return map;
}

function buildInitialDiscounts(settings: WorkspaceSettings): Record<string, DraftDiscountRow> {
  const map: Record<string, DraftDiscountRow> = {};
  const allKeys = [
    ...PRICING_TIERS.map((t) => `tier_price_${t.id}`),
    ...ALL_ADDON_CHOICES.map((c) => c.priceKey),
  ];
  for (const key of allKeys) {
    const d = settings.itemDiscounts?.[key];
    if (d && d.active && d.value > 0) {
      map[key] = {
        mode: d.type === 'fixed' ? 'fixed' : 'percent',
        value: String(d.value),
        label: d.label || '',
      };
    } else {
      map[key] = { mode: 'none', value: '', label: '' };
    }
  }
  return map;
}

export function AdminPricingPlansEditor({
  settings,
  onSavePricingConfig,
  onClose,
}: AdminPricingPlansEditorProps) {
  const [planDrafts, setPlanDrafts] = useState<Record<string, DraftPlanRow>>(() =>
    buildInitialPlans(settings)
  );
  const [addonPriceDrafts, setAddonPriceDrafts] = useState<Record<string, string>>(() =>
    buildInitialAddonPrices(settings)
  );
  const [discounts, setDiscounts] = useState<Record<string, DraftDiscountRow>>(() =>
    buildInitialDiscounts(settings)
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    setPlanDrafts(buildInitialPlans(settings));
    setAddonPriceDrafts(buildInitialAddonPrices(settings));
    setDiscounts(buildInitialDiscounts(settings));
  }, [settings]);

  function updatePlanField<K extends keyof DraftPlanRow>(
    planId: string,
    field: K,
    value: DraftPlanRow[K]
  ) {
    setPlanDrafts((prev) => ({
      ...prev,
      [planId]: { ...prev[planId], [field]: value },
    }));
  }

  function updateDiscountField<K extends keyof DraftDiscountRow>(
    itemKey: string,
    field: K,
    value: DraftDiscountRow[K]
  ) {
    setDiscounts((prev) => ({
      ...prev,
      [itemKey]: { ...(prev[itemKey] || { mode: 'none', value: '', label: '' }), [field]: value },
    }));
  }

  function buildItemDiscountsPayload(): Record<string, ItemDiscountConfig> {
    const out: Record<string, ItemDiscountConfig> = {};
    const allKeys = [
      ...PRICING_TIERS.map((t) => `tier_price_${t.id}`),
      ...ALL_ADDON_CHOICES.map((c) => c.priceKey),
    ];
    for (const key of allKeys) {
      const d = discounts[key];
      if (!d || d.mode === 'none') continue;
      const num = Number(d.value);
      if (!Number.isFinite(num) || num <= 0) continue;
      out[key] = {
        type: d.mode,
        value: d.mode === 'percent' ? Math.min(100, Math.max(1, num)) : Math.max(0.01, num),
        ...(d.label.trim() ? { label: d.label.trim().slice(0, 40) } : {}),
        active: true,
      };
    }
    return out;
  }

  async function handleSaveAll() {
    setSaving(true);
    setSavedBanner(null);
    try {
      const nextPriceOverrides: Record<string, number> = { ...(settings.priceOverrides || {}) };
      const nextPlanOverrides: Record<string, PlanOverrideConfig> = {};

      for (const raw of PRICING_TIERS) {
        const draft = planDrafts[raw.id];
        if (!draft) continue;
        const priceVal = Math.max(0, Math.round(Number(draft.priceUsd || 0) * 100) / 100);
        nextPriceOverrides[`tier_price_${raw.id}`] = priceVal;

        nextPlanOverrides[raw.id] = {
          name: draft.name.trim() || raw.name,
          maxStopsPerRouteNum: draft.stopsUnlimited
            ? null
            : Math.max(1, Math.round(Number(draft.stopsNum) || 1)),
          maxProjectsNum: draft.projectsUnlimited
            ? null
            : Math.max(1, Math.round(Number(draft.projectsNum) || 1)),
          maxVolunteersNum: draft.volunteersUnlimited
            ? null
            : Math.max(1, Math.round(Number(draft.volunteersNum) || 1)),
        };
      }

      for (const choice of ALL_ADDON_CHOICES) {
        const val = Math.max(0, Math.round(Number(addonPriceDrafts[choice.priceKey] ?? choice.defaultPriceUsd) * 100) / 100);
        nextPriceOverrides[choice.priceKey] = val;
      }

      const nextItemDiscounts = buildItemDiscountsPayload();

      await onSavePricingConfig({
        priceOverrides: nextPriceOverrides,
        planOverrides: nextPlanOverrides,
        itemDiscounts: nextItemDiscounts,
      });

      setSavedBanner('Saved all plan limits, add-on prices, and discounts live!');
    } finally {
      setSaving(false);
    }
  }

  async function handleResetDefaults() {
    setSaving(true);
    setSavedBanner(null);
    try {
      await onSavePricingConfig({
        priceOverrides: {},
        planOverrides: {},
        itemDiscounts: {},
      });
      setSavedBanner('Reset all plans, pricing, and discounts back to defaults.');
    } finally {
      setSaving(false);
    }
  }

  const livePreviewDiscounts = buildItemDiscountsPayload();

  return (
    <div className="rounded-2xl border-2 border-[#0D7A6B]/30 bg-white shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#005147] px-5 py-4 text-white">
        <div className="flex items-center gap-2.5">
          <Sliders className="h-4 w-4 text-teal-200 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold">
              Manage Plans, All Pricing &amp; Item Discounts
            </h2>
            <p className="text-[11px] text-teal-100">
              Change plan names, limits, any plan or add-on price, or discount specific items.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleResetDefaults()}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-3.5 py-1 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAll()}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1 text-xs font-bold text-[#005147] hover:bg-teal-50 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save All Changes'}</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[34px] rounded-full border border-white/25 px-3 py-1 text-xs text-teal-100 hover:bg-white/10 cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-6">
        {savedBanner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{savedBanner}</span>
          </div>
        )}

        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 text-[#0D7A6B]" aria-hidden="true" />
          <h3 className="text-sm font-bold text-slate-900">
            Subscription Plans — Names, Limits, Pricing &amp; Discounts
          </h3>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {PRICING_TIERS.map((raw) => {
            const draft = planDrafts[raw.id];
            const priceKey = `tier_price_${raw.id}`;
            const disc = discounts[priceKey] || { mode: 'none', value: '', label: '' };
            const basePriceNum = Math.max(0, Number(draft?.priceUsd || 0));
            const preview = applyItemDiscountUsd(basePriceNum, priceKey, livePreviewDiscounts);

            if (!draft) return null;
            return (
              <div
                key={raw.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3.5"
              >
                {/* Name + Monthly Price */}
                <div className="grid grid-cols-12 gap-2.5 items-end">
                  <div className="col-span-7">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Plan Name ({raw.id})
                    </label>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => updatePlanField(raw.id, 'name', e.target.value)}
                      className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-900"
                    />
                  </div>
                  <div className="col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Monthly Price ($)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={draft.priceUsd}
                      onChange={(e) => updatePlanField(raw.id, 'priceUsd', e.target.value)}
                      className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1 font-mono text-xs font-semibold text-slate-900 tabular-nums"
                    />
                  </div>
                </div>

                {/* What you get from this plan (Limits) */}
                <div className="grid grid-cols-3 gap-2.5 pt-1">
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <span className="block text-[11px] font-semibold text-slate-700">
                      Stops / Route
                    </span>
                    <input
                      type="number"
                      min="1"
                      disabled={draft.stopsUnlimited}
                      value={draft.stopsUnlimited ? '' : draft.stopsNum}
                      placeholder="Unlimited"
                      onChange={(e) => updatePlanField(raw.id, 'stopsNum', e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.stopsUnlimited}
                        onChange={(e) => updatePlanField(raw.id, 'stopsUnlimited', e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-300"
                      />
                      <span>Unlimited</span>
                    </label>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <span className="block text-[11px] font-semibold text-slate-700">Projects</span>
                    <input
                      type="number"
                      min="1"
                      disabled={draft.projectsUnlimited}
                      value={draft.projectsUnlimited ? '' : draft.projectsNum}
                      placeholder="Unlimited"
                      onChange={(e) => updatePlanField(raw.id, 'projectsNum', e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.projectsUnlimited}
                        onChange={(e) =>
                          updatePlanField(raw.id, 'projectsUnlimited', e.target.checked)
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300"
                      />
                      <span>Unlimited</span>
                    </label>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                    <span className="block text-[11px] font-semibold text-slate-700">
                      Volunteers
                    </span>
                    <input
                      type="number"
                      min="1"
                      disabled={draft.volunteersUnlimited}
                      value={draft.volunteersUnlimited ? '' : draft.volunteersNum}
                      placeholder="Unlimited"
                      onChange={(e) => updatePlanField(raw.id, 'volunteersNum', e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.volunteersUnlimited}
                        onChange={(e) =>
                          updatePlanField(raw.id, 'volunteersUnlimited', e.target.checked)
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300"
                      />
                      <span>Unlimited</span>
                    </label>
                  </div>
                </div>

                {/* Per-Plan Item Discount */}
                <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900">
                      <Percent className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      <span>Discount on {draft.name}</span>
                    </span>
                    {preview.discountUsd > 0 && (
                      <span className="font-mono text-[11px] font-bold text-emerald-800">
                        <span className="line-through text-slate-400 mr-1">
                          ${preview.originalUsd.toFixed(2)}
                        </span>
                        $
                        {preview.finalUsd % 1 === 0
                          ? preview.finalUsd.toFixed(0)
                          : preview.finalUsd.toFixed(2)}
                        /mo
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-12 gap-2">
                    <select
                      value={disc.mode}
                      onChange={(e) =>
                        updateDiscountField(
                          priceKey,
                          'mode',
                          e.target.value as 'none' | 'percent' | 'fixed'
                        )
                      }
                      className="col-span-4 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
                    >
                      <option value="none">No Discount</option>
                      <option value="percent">% Off</option>
                      <option value="fixed">$ Off</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={disc.mode === 'none'}
                      value={disc.mode === 'none' ? '' : disc.value}
                      onChange={(e) => updateDiscountField(priceKey, 'value', e.target.value)}
                      placeholder={disc.mode === 'percent' ? '20' : '10'}
                      className="col-span-3 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 disabled:bg-slate-100"
                    />
                    <input
                      type="text"
                      disabled={disc.mode === 'none'}
                      value={disc.mode === 'none' ? '' : disc.label}
                      onChange={(e) => updateDiscountField(priceKey, 'label', e.target.value)}
                      placeholder="Badge (optional)"
                      className="col-span-5 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Capacity Add-On Pricing & Discounts */}
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <div className="flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-[#0D7A6B]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">
              Capacity Add-On Tiers — Monthly Prices &amp; Discounts
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {ALL_ADDON_CHOICES.map((choice) => {
              const disc = discounts[choice.priceKey] || { mode: 'none', value: '', label: '' };
              const rawUsd = Math.max(0, Number(addonPriceDrafts[choice.priceKey] ?? choice.defaultPriceUsd));
              const preview = applyItemDiscountUsd(rawUsd, choice.priceKey, livePreviewDiscounts);

              return (
                <div
                  key={choice.priceKey}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">{choice.title}</span>
                    {preview.discountUsd > 0 && (
                      <span className="font-mono text-[11px] font-bold text-emerald-700">
                        ${preview.finalUsd.toFixed(2)}/mo
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs text-slate-500">$</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={addonPriceDrafts[choice.priceKey] ?? String(choice.defaultPriceUsd)}
                      onChange={(e) =>
                        setAddonPriceDrafts((prev) => ({
                          ...prev,
                          [choice.priceKey]: e.target.value,
                        }))
                      }
                      className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs font-semibold text-slate-900 tabular-nums"
                    />
                    <span className="text-[11px] text-slate-500">/mo</span>
                  </div>
                  <div className="grid grid-cols-12 gap-1.5">
                    <select
                      value={disc.mode}
                      onChange={(e) =>
                        updateDiscountField(
                          choice.priceKey,
                          'mode',
                          e.target.value as 'none' | 'percent' | 'fixed'
                        )
                      }
                      className="col-span-5 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-800"
                    >
                      <option value="none">No Disc.</option>
                      <option value="percent">% Off</option>
                      <option value="fixed">$ Off</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={disc.mode === 'none'}
                      value={disc.mode === 'none' ? '' : disc.value}
                      onChange={(e) => updateDiscountField(choice.priceKey, 'value', e.target.value)}
                      placeholder="Amt"
                      className="col-span-3 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] text-slate-900 disabled:bg-slate-100"
                    />
                    <input
                      type="text"
                      disabled={disc.mode === 'none'}
                      value={disc.mode === 'none' ? '' : disc.label}
                      onChange={(e) => updateDiscountField(choice.priceKey, 'label', e.target.value)}
                      placeholder="Label"
                      className="col-span-4 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Save Row */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAll()}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-6 py-2 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save All Plans, Pricing & Discounts'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
