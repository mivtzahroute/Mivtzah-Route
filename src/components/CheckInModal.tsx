import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ACCESS_TAG_LABELS,
  AccessDetailTag,
  CheckInOutcome,
  Project,
  ProjectFieldDefinition,
  RoutePlan,
  RouteStop,
} from '../types/app';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  DollarSign,
  KeyRound,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';

export interface CheckInSubmission {
  outcome: CheckInOutcome;
  personStatus?: string;
  customFieldValues?: Record<string, string>;
  accessTag: AccessDetailTag;
  gateCode: string;
  note: string;
}

interface CheckInModalProps {
  stop: RouteStop;
  project: Project | null;
  route?: RoutePlan | null;
  isVolunteerMode?: boolean;
  hasNextStop?: boolean;
  onOpenManageFields?: () => void;
  onSubmit: (payload: CheckInSubmission, advanceToNext?: boolean) => Promise<void>;
  onClose: () => void;
}

const DONATION_QUICK_AMOUNTS = ['18', '36', '54', '100', '180'];

export function CheckInModal({
  stop,
  project,
  route,
  isVolunteerMode = false,
  hasNextStop = false,
  onOpenManageFields,
  onSubmit,
  onClose,
}: CheckInModalProps) {
  const customFields: ProjectFieldDefinition[] = useMemo(() => {
    const routeFields = route?.customCheckInFields ?? [];
    const projFields = project?.customFields ?? [];
    const merged: ProjectFieldDefinition[] = [];
    const seen = new Set<string>();
    [...routeFields, ...projFields].forEach((f) => {
      const k = f.label.trim().toLowerCase();
      if (k === 'gave donation') return;
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(f);
      }
    });
    return merged;
  }, [route?.customCheckInFields, project?.customFields]);

  const personStatuses: string[] = useMemo(() => {
    if (project?.personStatuses && project.personStatuses.length > 0) {
      return project.personStatuses;
    }
    return ['Completed Visit', 'Not Home', 'Come Back Later', 'Moved / Wrong Address'];
  }, [project]);

  const [outcome, setOutcome] = useState<CheckInOutcome>(
    isVolunteerMode ? 'completed' : stop.checkInOutcome ?? 'completed'
  );
  const [personStatus, setPersonStatus] = useState<string>(
    isVolunteerMode ? personStatuses[0] || '' : stop.personStatus || personStatuses[0] || ''
  );

  // Dedicated 1-tap Gave Donation state (never pre-fills prior history for volunteers!)
  const priorDonationRaw = isVolunteerMode ? '' : stop.customFieldValues?.['Gave Donation'] || '';
  const [gaveDonation, setGaveDonation] = useState<'yes' | 'no' | ''>(() => {
    if (priorDonationRaw.toLowerCase().startsWith('yes')) return 'yes';
    if (priorDonationRaw.toLowerCase() === 'no') return 'no';
    return '';
  });
  const [donationAmount, setDonationAmount] = useState<string>(() => {
    const match = priorDonationRaw.match(/\$([\d.,]+)/);
    return match ? match[1] : '';
  });

  const [customValues, setCustomValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    customFields.forEach((f) => {
      init[f.label] = isVolunteerMode ? '' : stop.customFieldValues?.[f.label] ?? '';
    });
    return init;
  });

  const [accessTag, setAccessTag] = useState<AccessDetailTag>(stop.accessTag ?? 'none');
  const [gateCode, setGateCode] = useState<string>(stop.gateCode ?? '');
  const [note, setNote] = useState<string>(isVolunteerMode ? '' : stop.checkInNote ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setOutcome(isVolunteerMode ? 'completed' : stop.checkInOutcome ?? 'completed');
    setPersonStatus(
      isVolunteerMode ? personStatuses[0] || '' : stop.personStatus || personStatuses[0] || ''
    );
    const prevDon = isVolunteerMode ? '' : stop.customFieldValues?.['Gave Donation'] || '';
    if (prevDon.toLowerCase().startsWith('yes')) {
      setGaveDonation('yes');
      const m = prevDon.match(/\$([\d.,]+)/);
      setDonationAmount(m ? m[1] : '');
    } else if (prevDon.toLowerCase() === 'no') {
      setGaveDonation('no');
      setDonationAmount('');
    } else {
      setGaveDonation('');
      setDonationAmount('');
    }
    const init: Record<string, string> = {};
    customFields.forEach((f) => {
      init[f.label] = isVolunteerMode ? '' : stop.customFieldValues?.[f.label] ?? '';
    });
    setCustomValues(init);
    setAccessTag(stop.accessTag ?? 'none');
    setGateCode(stop.gateCode ?? '');
    setNote(isVolunteerMode ? '' : stop.checkInNote ?? '');
  }, [stop, customFields, personStatuses, isVolunteerMode]);

  function buildPayload(): CheckInSubmission {
    const cleanedCustom: Record<string, string> = {};
    if (gaveDonation === 'yes') {
      const cleanedAmt = donationAmount.trim().replace(/^\$/, '');
      cleanedCustom['Gave Donation'] = cleanedAmt ? `Yes ($${cleanedAmt})` : 'Yes';
    } else if (gaveDonation === 'no') {
      cleanedCustom['Gave Donation'] = 'No';
    }
    Object.entries(customValues).forEach(([k, v]) => {
      if (v.trim()) cleanedCustom[k] = v.trim();
    });

    return {
      outcome,
      personStatus: personStatus || undefined,
      customFieldValues: Object.keys(cleanedCustom).length > 0 ? cleanedCustom : undefined,
      accessTag: outcome === 'moved' ? 'moved' : accessTag,
      gateCode: gateCode.trim(),
      note: note.trim(),
    };
  }

  async function submitCheckIn(advanceToNext: boolean) {
    setSaving(true);
    try {
      await onSubmit(buildPayload(), advanceToNext);
      if (!advanceToNext) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitCheckIn(false);
  }

  // Visual 3-tile selector matching Screen 3 of the driving reference ("COME BACK | LEFT BY DOOR | DONE")
  const primaryTile: 'come_back' | 'left_by_door' | 'done' =
    outcome === 'completed'
      ? 'done'
      : outcome === 'left_by_door'
      ? 'left_by_door'
      : 'come_back';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkin-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 sm:p-4"
    >
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Clean Header matching "Close | Set Your Visit Status" */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-[#3955B8] hover:underline cursor-pointer"
          >
            Close
          </button>
          <div className="text-center min-w-0 px-2">
            <h2 id="checkin-modal-title" className="font-display text-sm font-bold text-slate-900">
              Set Your Visit Status
            </h2>
            <p className="text-[11px] text-slate-500 truncate">{stop.label}</p>
          </div>
          <div className="w-10 text-right">
            {onOpenManageFields && !isVolunteerMode && (
              <button
                type="button"
                onClick={onOpenManageFields}
                title="Manage custom fields"
                aria-label="Manage custom fields"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="overflow-y-auto flex-1 flex flex-col">
          <div className="p-4 sm:p-5 space-y-4 flex-1">
            {/* Prominent Gate Code Reminder when visiting */}
            {stop.gateCode && (
              <div className="rounded-xl border-2 border-amber-300 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                  <KeyRound className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                  <span>Gate / Access Code</span>
                </div>
                <span className="rounded-md bg-amber-200 px-2.5 py-0.5 font-mono text-sm font-bold text-amber-950">
                  #{stop.gateCode}
                </span>
              </div>
            )}

            {/* 3 Big Status Tiles: NOT HOME / COME BACK | LEFT BY DOOR | DONE (Matches Screen 3 of Reference!) */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setOutcome('come_back')}
                className={`flex flex-col items-center justify-center gap-1.5 rounded-xl py-4 px-2 text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
                  primaryTile === 'come_back' && outcome !== 'moved'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'bg-slate-200/80 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full ${
                    primaryTile === 'come_back' && outcome !== 'moved'
                      ? 'bg-white text-amber-600'
                      : 'bg-white text-slate-500'
                  }`}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Not Home</span>
              </button>

              <button
                type="button"
                onClick={() => setOutcome('left_by_door')}
                className={`flex flex-col items-center justify-center gap-1.5 rounded-xl py-4 px-2 text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
                  primaryTile === 'left_by_door'
                    ? 'bg-[#3955B8] text-white shadow-sm'
                    : 'bg-slate-200/80 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full ${
                    primaryTile === 'left_by_door' ? 'bg-white text-[#3955B8]' : 'bg-white text-slate-500'
                  }`}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Left at Door</span>
              </button>

              <button
                type="button"
                onClick={() => setOutcome('completed')}
                className={`flex flex-col items-center justify-center gap-1.5 rounded-xl py-4 px-2 text-xs font-bold uppercase tracking-wide transition-all cursor-pointer ${
                  primaryTile === 'done'
                    ? 'bg-[#7CB342] text-white shadow-sm'
                    : 'bg-slate-200/80 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full ${
                    primaryTile === 'done' ? 'bg-white text-[#7CB342]' : 'bg-white text-slate-500'
                  }`}
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Done</span>
              </button>
            </div>

            {/* Extra Quick Alert Flag for Moved / Wrong Address */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setOutcome(outcome === 'moved' ? 'completed' : 'moved')}
                className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer ${
                  outcome === 'moved'
                    ? 'border-red-600 bg-red-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Moved / Wrong Address</span>
              </button>
              <span className="text-[11px] text-slate-400">{stop.address.split(',')[0]}</span>
            </div>

            {outcome === 'moved' && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-900">
                Moved Alert will be flagged in Reports for the Shliach to update the directory.
              </div>
            )}

            {/* Dedicated 1-Tap Gave Donation Field */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-950">
                  <DollarSign className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>Gave Donation?</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGaveDonation(gaveDonation === 'yes' ? '' : 'yes')}
                    className={`min-h-[32px] rounded-lg px-3.5 py-1 text-xs font-semibold cursor-pointer ${
                      gaveDonation === 'yes'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50'
                    }`}
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGaveDonation(gaveDonation === 'no' ? '' : 'no');
                      setDonationAmount('');
                    }}
                    className={`min-h-[32px] rounded-lg px-3.5 py-1 text-xs font-semibold cursor-pointer ${
                      gaveDonation === 'no'
                        ? 'bg-slate-800 text-white'
                        : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    No
                  </button>
                </div>
              </div>

              {gaveDonation === 'yes' && (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {DONATION_QUICK_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setDonationAmount(amt)}
                        className={`min-h-[30px] rounded-md px-2.5 py-1 font-mono text-xs font-semibold cursor-pointer ${
                          donationAmount === amt
                            ? 'bg-emerald-700 text-white'
                            : 'border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100'
                        }`}
                      >
                        ${amt}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-emerald-900">$</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={donationAmount}
                      onChange={(e) => setDonationAmount(e.target.value)}
                      placeholder="Custom amount (optional)"
                      aria-label="Donation amount in dollars"
                      className="min-h-[34px] flex-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Custom Route / Project Check-In Fields */}
            {customFields.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Route Fields
                </p>
                {customFields.map((field) => {
                  const val = customValues[field.label] ?? '';
                  return (
                    <div key={field.id} className="space-y-1">
                      <label className="block text-xs font-medium text-slate-800">
                        {field.label}
                      </label>
                      {field.type === 'boolean' ? (
                        <div className="flex gap-2">
                          {['Yes', 'No'].map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setCustomValues((prev) => ({
                                  ...prev,
                                  [field.label]: prev[field.label] === opt ? '' : opt,
                                }))
                              }
                              className={`min-h-[34px] flex-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                                val === opt
                                  ? 'border-[#0D7A6B] bg-[#0D7A6B] text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      ) : field.type === 'select' && field.options && field.options.length > 0 ? (
                        <select
                          value={val}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [field.label]: e.target.value }))
                          }
                          className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                        >
                          <option value="">Select...</option>
                          {field.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={field.type === 'number' ? 'number' : 'text'}
                          value={val}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [field.label]: e.target.value }))
                          }
                          placeholder={field.type === 'number' ? '0' : `Enter ${field.label.toLowerCase()}...`}
                          className="w-full min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Notes + Access Info */}
            <div className="space-y-3">
              <div>
                <label htmlFor="checkin-note" className="block text-xs font-semibold text-slate-700">
                  Notes
                </label>
                <textarea
                  id="checkin-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional visit note..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-[#0D7A6B] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="checkin-access-tag" className="block text-xs font-medium text-slate-600">
                    Entry / Access Tag
                  </label>
                  <select
                    id="checkin-access-tag"
                    value={outcome === 'moved' ? 'moved' : accessTag}
                    onChange={(e) => setAccessTag(e.target.value as AccessDetailTag)}
                    className="mt-1 w-full min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
                  >
                    {(Object.keys(ACCESS_TAG_LABELS) as AccessDetailTag[]).map((key) => (
                      <option key={key} value={key}>
                        {ACCESS_TAG_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="checkin-gate-code" className="block text-xs font-medium text-slate-600">
                    Gate / Buzzer Code
                  </label>
                  <input
                    id="checkin-gate-code"
                    type="text"
                    value={gateCode}
                    onChange={(e) => setGateCode(e.target.value)}
                    placeholder="e.g. #4821"
                    className="mt-1 w-full min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Green Full-Width Footer Bar matching Screen 3 ("MARK AS DONE") */}
          <div className="border-t border-slate-200 bg-white flex">
            {hasNextStop ? (
              <>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[50px] px-4 py-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void submitCheckIn(true)}
                  className="flex-1 min-h-[50px] inline-flex items-center justify-center gap-2 bg-[#7CB342] hover:bg-[#689F38] px-4 py-3 text-sm font-bold uppercase tracking-wider text-white disabled:opacity-50 cursor-pointer"
                >
                  <span>{saving ? 'Saving...' : 'Mark as Done & Next'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            ) : (
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[50px] bg-[#7CB342] hover:bg-[#689F38] px-4 py-3 text-sm font-bold uppercase tracking-wider text-white disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Mark as Done'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
