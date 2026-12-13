import { FormEvent, useMemo, useState } from 'react';
import {
  ActivityEntityType,
  ActivityLog,
  AnnouncementTone,
  BillingCharge,
  CheckInReport,
  ItemDiscountConfig,
  PlanOverrideConfig,
  PlanTier,
  Project,
  ProjectTypePreset,
  PromoCode,
  PromoDiscountType,
  PromoScope,
  RoutePlan,
  TravelMode,
  UserProfile,
  UserRole,
  UserSession,
  Volunteer,
  WorkspaceSettings,
} from '../types/app';
import { formatCents } from '../lib/dedupe';
import { EditableText } from './AdminEditable';
import { AdminPricingPlansEditor } from './AdminPricingPlansEditor';
import {
  Activity,
  Database,
  DollarSign,
  Gift,
  History,
  KeyRound,
  LogIn,
  LogOut,
  Megaphone,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Settings,
  Shield,
  Sliders,
  Trash2,
  Type,
  Users,
} from 'lucide-react';

interface AdminSettingsViewProps {
  currentAdminUid: string;
  settings: WorkspaceSettings;
  allUsers: UserProfile[];
  activeSessions: UserSession[];
  promoCodes: PromoCode[];
  customProjectTypes: ProjectTypePreset[];
  allProjects: Project[];
  allRoutes: RoutePlan[];
  allVolunteers: Volunteer[];
  allCharges: BillingCharge[];
  allReports: CheckInReport[];
  activityLogs: ActivityLog[];
  editMode: boolean;
  onToggleEditMode: () => void;
  onSaveSettings: (updates: Omit<WorkspaceSettings, 'updatedByUid' | 'updatedAt'>) => Promise<void>;
  onSavePricingConfig: (updates: {
    priceOverrides: Record<string, number>;
    planOverrides: Record<string, PlanOverrideConfig>;
    itemDiscounts: Record<string, ItemDiscountConfig>;
  }) => Promise<void>;
  onImpersonateUser: (targetUser: UserProfile) => void;
  onUpdateUserAccount: (
    targetUid: string,
    updates: {
      displayName?: string;
      role: UserRole;
      plan: PlanTier;
      compedAccess: boolean;
      compedReason: string;
      baseFeeCents: number;
      ratePerMileCents: number;
      ratePerStopCents: number;
      extraProjects?: number;
      extraStopsPerRoute?: number;
      extraVolunteers?: number;
    }
  ) => Promise<void>;
  onDeleteUserAccount: (targetUid: string) => Promise<void>;
  onResetUserSession: (targetUid: string) => Promise<void>;
  onCreatePromoCode: (payload: {
    code: string;
    description: string;
    discountType: PromoDiscountType;
    discountValue: number;
    appliesTo: PromoScope;
    maxRedemptions: number;
    perUserLimit?: number;
    expiresAt?: string;
    minPurchaseCents?: number;
    maxDiscountCents?: number;
  }) => Promise<void>;
  onTogglePromoCodeActive: (codeId: string, active: boolean) => Promise<void>;
  onDeletePromoCode: (codeId: string) => Promise<void>;
  onDeleteCustomProjectType: (templateId: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onDeleteRoute: (route: RoutePlan) => Promise<void>;
  onDeleteVolunteer: (volunteerId: string) => Promise<void>;
  onDeleteCharge: (chargeId: string) => Promise<void>;
  onDeleteCheckInReport: (checkinId: string) => Promise<void>;
  onDeleteActivityLog: (logId: string) => Promise<void>;
}

type AdminSection = 'settings' | 'pricing' | 'accounts' | 'records';
type AccountFilter = 'all' | 'shliach' | 'volunteer' | 'admin' | 'comped' | 'online';
type RecordCategory = 'projects' | 'routes' | 'volunteers' | 'charges' | 'reports';

function formatTs(ts: unknown): string {
  if (!ts) return 'Recently';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  return 'Recorded';
}

export function AdminSettingsView({
  currentAdminUid,
  settings,
  allUsers,
  activeSessions,
  promoCodes,
  customProjectTypes,
  allProjects,
  allRoutes,
  allVolunteers,
  allCharges,
  allReports,
  activityLogs,
  editMode,
  onToggleEditMode,
  onSaveSettings,
  onSavePricingConfig,
  onImpersonateUser,
  onUpdateUserAccount,
  onDeleteUserAccount,
  onResetUserSession,
  onDeleteCustomProjectType,
  onDeleteProject,
  onDeleteRoute,
  onDeleteVolunteer,
  onDeleteCharge,
  onDeleteCheckInReport,
  onDeleteActivityLog,
}: AdminSettingsViewProps) {
  const [section, setSection] = useState<AdminSection>('settings');

  // Workspace Settings + Announcement Form
  const [brandTitle, setBrandTitle] = useState(settings.brandTitle || 'Mivtzah Route');
  const [defaultServiceMinutes, setDefaultServiceMinutes] = useState(
    String(settings.defaultServiceMinutes ?? 5)
  );
  const [defaultTravelMode, setDefaultTravelMode] = useState<TravelMode>(
    settings.defaultTravelMode || 'DRIVING'
  );
  const [freeOutreachMode, setFreeOutreachMode] = useState(Boolean(settings.freeOutreachMode));
  const [allowVolunteerStatusEdits, setAllowVolunteerStatusEdits] = useState(
    Boolean(settings.allowVolunteerStatusEdits)
  );
  const [announcementEnabled, setAnnouncementEnabled] = useState(
    Boolean(settings.announcementEnabled)
  );
  const [announcementText, setAnnouncementText] = useState(settings.announcementText || '');
  const [announcementTone, setAnnouncementTone] = useState<AnnouncementTone>(
    settings.announcementTone || 'info'
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Text & Price Overrides Editor
  const [overrideEdits, setOverrideEdits] = useState<Record<string, string>>({});
  const [priceOverrideEdits, setPriceOverrideEdits] = useState<Record<string, string>>({});

  // All Accounts Filter & Search
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('all');
  const [accountSearch, setAccountSearch] = useState('');
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('shliach');
  const [editPlan, setEditPlan] = useState<PlanTier>('starter');
  const [editComped, setEditComped] = useState(false);
  const [editCompReason, setEditCompReason] = useState('');
  const [editBaseDollars, setEditBaseDollars] = useState('9.00');
  const [editMileDollars, setEditMileDollars] = useState('1.10');
  const [editStopDollars, setEditStopDollars] = useState('1.50');
  const [editExtraProjects, setEditExtraProjects] = useState('0');
  const [editExtraStops, setEditExtraStops] = useState('0');
  const [editExtraVolunteers, setEditExtraVolunteers] = useState('0');
  const [savingUser, setSavingUser] = useState(false);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  // History & Cross-Account Records
  const [historySearch, setHistorySearch] = useState('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'all' | ActivityEntityType>('all');
  const [recordCat, setRecordCat] = useState<RecordCategory>('projects');
  const [recordSearch, setRecordSearch] = useState('');
  const [confirmDeleteRecordId, setConfirmDeleteRecordId] = useState<string | null>(null);

  const sessionMap = useMemo(() => {
    const map: Record<string, UserSession> = {};
    activeSessions.forEach((s) => {
      map[s.uid] = s;
    });
    return map;
  }, [activeSessions]);

  const userEmailMap = useMemo(() => {
    const map: Record<string, string> = {};
    allUsers.forEach((u) => {
      map[u.uid] = u.email;
    });
    return map;
  }, [allUsers]);

  const filteredUsers = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (accountFilter === 'shliach' && u.role !== 'shliach') return false;
      if (accountFilter === 'volunteer' && u.role !== 'volunteer') return false;
      if (accountFilter === 'admin' && u.role !== 'admin') return false;
      if (accountFilter === 'comped' && !u.compedAccess) return false;
      if (accountFilter === 'online' && !sessionMap[u.uid]) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.compedReason || '').toLowerCase().includes(q)
      );
    });
  }, [allUsers, accountFilter, accountSearch, sessionMap]);

  const filteredLogs = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return activityLogs.filter((log) => {
      if (historyTypeFilter !== 'all' && log.entityType !== historyTypeFilter) return false;
      if (!q) return true;
      return (
        log.entityLabel.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        (log.actorEmail || '').toLowerCase().includes(q) ||
        (log.details || '').toLowerCase().includes(q)
      );
    });
  }, [activityLogs, historySearch, historyTypeFilter]);

  async function handleSaveSettingsSubmit(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await onSaveSettings({
        brandTitle: brandTitle.trim() || 'Mivtzah Route',
        defaultServiceMinutes: Number(defaultServiceMinutes) || 5,
        defaultTravelMode,
        freeOutreachMode,
        allowVolunteerStatusEdits,
        announcementEnabled,
        announcementText: announcementText.trim(),
        announcementTone,
        textOverrides: settings.textOverrides || {},
        priceOverrides: settings.priceOverrides || {},
        planOverrides: settings.planOverrides || {},
        itemDiscounts: settings.itemDiscounts || {},
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveOverrideKey(key: string, nextVal: string) {
    const nextMap = { ...(settings.textOverrides || {}) };
    if (nextVal.trim()) {
      nextMap[key] = nextVal.trim();
    } else {
      delete nextMap[key];
    }
    await onSaveSettings({
      brandTitle: settings.brandTitle || 'Mivtzah Route',
      defaultServiceMinutes: settings.defaultServiceMinutes ?? 5,
      defaultTravelMode: settings.defaultTravelMode || 'DRIVING',
      freeOutreachMode: Boolean(settings.freeOutreachMode),
      allowVolunteerStatusEdits: Boolean(settings.allowVolunteerStatusEdits),
      announcementEnabled: Boolean(settings.announcementEnabled),
      announcementText: settings.announcementText || '',
      announcementTone: settings.announcementTone || 'info',
      textOverrides: nextMap,
      priceOverrides: settings.priceOverrides || {},
      planOverrides: settings.planOverrides || {},
      itemDiscounts: settings.itemDiscounts || {},
    });
  }

  async function handleSavePriceOverrideKey(key: string, valStr: string | null) {
    const nextMap = { ...(settings.priceOverrides || {}) };
    if (valStr === null) {
      delete nextMap[key];
    } else {
      const num = Math.max(0, Number(valStr || 0));
      nextMap[key] = Math.round(num * 100) / 100;
    }
    await onSaveSettings({
      brandTitle: settings.brandTitle || 'Mivtzah Route',
      defaultServiceMinutes: settings.defaultServiceMinutes ?? 5,
      defaultTravelMode: settings.defaultTravelMode || 'DRIVING',
      freeOutreachMode: Boolean(settings.freeOutreachMode),
      allowVolunteerStatusEdits: Boolean(settings.allowVolunteerStatusEdits),
      announcementEnabled: Boolean(settings.announcementEnabled),
      announcementText: settings.announcementText || '',
      announcementTone: settings.announcementTone || 'info',
      textOverrides: settings.textOverrides || {},
      priceOverrides: nextMap,
      planOverrides: settings.planOverrides || {},
      itemDiscounts: settings.itemDiscounts || {},
    });
  }

  async function handleResetAllOverrides() {
    await onSaveSettings({
      brandTitle: settings.brandTitle || 'Mivtzah Route',
      defaultServiceMinutes: settings.defaultServiceMinutes ?? 5,
      defaultTravelMode: settings.defaultTravelMode || 'DRIVING',
      freeOutreachMode: Boolean(settings.freeOutreachMode),
      allowVolunteerStatusEdits: Boolean(settings.allowVolunteerStatusEdits),
      announcementEnabled: Boolean(settings.announcementEnabled),
      announcementText: settings.announcementText || '',
      announcementTone: settings.announcementTone || 'info',
      textOverrides: {},
      priceOverrides: {},
      planOverrides: settings.planOverrides || {},
      itemDiscounts: settings.itemDiscounts || {},
    });
    setOverrideEdits({});
    setPriceOverrideEdits({});
  }

  function startEditingUser(u: UserProfile) {
    setEditingUid(u.uid);
    setEditDisplayName(u.displayName || '');
    setEditRole(u.role);
    setEditPlan(u.plan);
    setEditComped(Boolean(u.compedAccess));
    setEditCompReason(u.compedReason || '');
    setEditBaseDollars((u.baseFeeCents / 100).toFixed(2));
    setEditMileDollars((u.ratePerMileCents / 100).toFixed(2));
    setEditStopDollars((u.ratePerStopCents / 100).toFixed(2));
    setEditExtraProjects(String(u.extraProjects ?? 0));
    setEditExtraStops(String(u.extraStopsPerRoute ?? 0));
    setEditExtraVolunteers(String(u.extraVolunteers ?? 0));
  }

  async function handleSaveUser(u: UserProfile) {
    setSavingUser(true);
    try {
      await onUpdateUserAccount(u.uid, {
        displayName: editDisplayName.trim() || u.displayName,
        role: editRole,
        plan: editPlan,
        compedAccess: editComped,
        compedReason: editCompReason.trim(),
        baseFeeCents: Math.max(0, Math.round(Number(editBaseDollars || 0) * 100)),
        ratePerMileCents: Math.max(0, Math.round(Number(editMileDollars || 0) * 100)),
        ratePerStopCents: Math.max(0, Math.round(Number(editStopDollars || 0) * 100)),
        extraProjects: Math.max(0, Number(editExtraProjects || 0)),
        extraStopsPerRoute: Math.max(0, Number(editExtraStops || 0)),
        extraVolunteers: Math.max(0, Number(editExtraVolunteers || 0)),
      });
      setEditingUid(null);
    } finally {
      setSavingUser(false);
    }
  }

  async function handleQuickGrantFree(u: UserProfile) {
    await onUpdateUserAccount(u.uid, {
      displayName: u.displayName,
      role: u.role,
      plan: 'enterprise',
      compedAccess: true,
      compedReason: 'Admin Free Grant (100% Comped)',
      baseFeeCents: 0,
      ratePerMileCents: 0,
      ratePerStopCents: 0,
      extraProjects: u.extraProjects ?? 0,
      extraStopsPerRoute: u.extraStopsPerRoute ?? 0,
      extraVolunteers: u.extraVolunteers ?? 0,
    });
  }

  const textOverrideEntries = Object.entries(settings.textOverrides || {});
  const priceOverrideEntries = Object.entries(settings.priceOverrides || {});

  const qRec = recordSearch.trim().toLowerCase();

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-8 space-y-8">
      {/* Header + Admin Edit Mode Control */}
      <div className="border-b border-slate-200 pb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-700">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            <EditableText textKey="admin_kicker" defaultText="Admin Control Center" />
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900">
            <EditableText
              textKey="admin_title"
              defaultText="Announcements, Promo Limits, Accounts & History"
            />
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            <EditableText
              textKey="admin_subtitle"
              multiline
              defaultText="Broadcast announcements, edit any text or price inline, manage Shliach & Volunteer accounts, inspect activity history, and delete any record."
            />
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleEditMode}
          className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            editMode
              ? 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
              : 'border-indigo-300 bg-indigo-50 text-indigo-900 hover:bg-indigo-100'
          }`}
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{editMode ? 'Exit Admin Edit Mode' : 'Enter Admin Edit Mode (Click Text/Prices)'}</span>
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'settings', label: 'Settings & Announcements', icon: Settings },
            { id: 'pricing', label: 'Plans, Prices & Discounts', icon: Sliders },
            { id: 'accounts', label: `All Accounts (${allUsers.length})`, icon: Users },
            {
              id: 'records',
              label: `All Records & History (${activityLogs.length})`,
              icon: History,
            },
          ] as Array<{ id: AdminSection; label: string; icon: typeof Settings }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`min-h-[38px] inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION: Plans, All Pricing & Per-Plan Discounts */}
      {section === 'pricing' && (
        <AdminPricingPlansEditor
          settings={settings}
          onSavePricingConfig={onSavePricingConfig}
        />
      )}

      {/* SECTION 1: Settings, Announcements & Inline Overrides */}
      {section === 'settings' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 gap-8">
            {/* Global Settings & Top-of-Page Announcement */}
            <form
              onSubmit={handleSaveSettingsSubmit}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-indigo-700" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-900">
                  Top-of-Page Announcement &amp; Defaults
                </h2>
              </div>

              {/* Announcement Box */}
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                <label className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-900 cursor-pointer">
                  <span>Show Top Announcement Banner</span>
                  <input
                    type="checkbox"
                    checked={announcementEnabled}
                    onChange={(e) => setAnnouncementEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                </label>

                <div>
                  <label htmlFor="ws-ann-text" className="block text-[11px] font-medium text-slate-700 mb-1">
                    Announcement Message (visible to everyone)
                  </label>
                  <textarea
                    id="ws-ann-text"
                    rows={2}
                    maxLength={280}
                    value={announcementText}
                    onChange={(e) => setAnnouncementText(e.target.value)}
                    placeholder="e.g. Chanukah Menorah routes open tonight! Use code MENORAH50 for 50% off."
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label htmlFor="ws-ann-tone" className="block text-[11px] font-medium text-slate-700 mb-1">
                    Banner Style
                  </label>
                  <select
                    id="ws-ann-tone"
                    value={announcementTone}
                    onChange={(e) => setAnnouncementTone(e.target.value as AnnouncementTone)}
                    className="w-full min-h-[36px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                  >
                    <option value="info">Indigo Highlight (Update / Info)</option>
                    <option value="success">Emerald Highlight (Promo / Good News)</option>
                    <option value="warning">Amber Highlight (Important Alert)</option>
                  </select>
                </div>
              </div>

              {/* Core Dispatch Settings */}
              <div>
                <label htmlFor="ws-brand-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Workspace Brand Name
                </label>
                <input
                  id="ws-brand-title"
                  type="text"
                  required
                  value={brandTitle}
                  onChange={(e) => setBrandTitle(e.target.value)}
                  className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ws-service-min" className="block text-xs font-medium text-slate-700 mb-1">
                    Default Stop Time (min)
                  </label>
                  <input
                    id="ws-service-min"
                    type="number"
                    min="0"
                    max="480"
                    value={defaultServiceMinutes}
                    onChange={(e) => setDefaultServiceMinutes(e.target.value)}
                    className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="ws-travel-mode" className="block text-xs font-medium text-slate-700 mb-1">
                    Default Travel Mode
                  </label>
                  <select
                    id="ws-travel-mode"
                    value={defaultTravelMode}
                    onChange={(e) => setDefaultTravelMode(e.target.value as TravelMode)}
                    className="w-full min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  >
                    <option value="DRIVING">Driving</option>
                    <option value="BICYCLING">Bicycling</option>
                    <option value="WALKING">Walking</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-slate-200 pt-3">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={freeOutreachMode}
                    onChange={(e) => setFreeOutreachMode(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  />
                  <span>
                    <strong className="font-medium text-slate-900">Free Community Outreach Mode</strong>
                    <span className="block text-[11px] text-slate-500">
                      Defaults new route charges to $0.00 (Free) across the workspace.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowVolunteerStatusEdits}
                    onChange={(e) => setAllowVolunteerStatusEdits(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  />
                  <span>
                    <strong className="font-medium text-slate-900">
                      Allow Volunteers to Log Person Statuses &amp; Gate Codes
                    </strong>
                    <span className="block text-[11px] text-slate-500">
                      Enables field volunteers to update check-in outcomes, custom project fields, and moved alerts.
                    </span>
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{savingSettings ? 'Saving Settings...' : 'Save Announcement & Global Settings'}</span>
              </button>
            </form>
          </div>

          {/* Live Text & Price Overrides Manager */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Live Admin Edit Mode — Saved Text &amp; Price Overrides
                </h2>
                <p className="text-xs text-slate-500">
                  Turn on Admin Edit Mode above to click and edit any highlighted text or price directly on the Pricing or Home pages, or fine-tune saved overrides below.
                </p>
              </div>
              {(textOverrideEntries.length > 0 || priceOverrideEntries.length > 0) && (
                <button
                  type="button"
                  onClick={() => void handleResetAllOverrides()}
                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset All Overrides</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Type className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                  <span>Text Overrides ({textOverrideEntries.length})</span>
                </h3>
                {textOverrideEntries.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                    No custom text overrides yet. Enable Admin Edit Mode and click any dashed text on Pricing or Home to customize it.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {textOverrideEntries.map(([key, val]) => {
                      const draftVal = overrideEdits[key] ?? val;
                      return (
                        <div
                          key={key}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                        >
                          <span className="font-mono text-[11px] text-slate-500 min-w-[130px]">{key}</span>
                          <input
                            type="text"
                            value={draftVal}
                            onChange={(e) =>
                              setOverrideEdits((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            className="flex-1 min-w-[160px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveOverrideKey(key, draftVal)}
                            className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveOverrideKey(key, '')}
                            aria-label={`Delete override ${key}`}
                            className="rounded p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <DollarSign className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Price Overrides ({priceOverrideEntries.length})</span>
                </h3>
                {priceOverrideEntries.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                    No custom price overrides yet. Enable Admin Edit Mode and click any plan or add-on dollar amount to override it live.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {priceOverrideEntries.map(([key, val]) => {
                      const draftNum = priceOverrideEdits[key] ?? String(val);
                      return (
                        <div
                          key={key}
                          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                        >
                          <span className="font-mono text-[11px] text-slate-500 flex-1">{key}</span>
                          <span className="font-mono text-slate-500">$</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={draftNum}
                            onChange={(e) =>
                              setPriceOverrideEdits((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            className="w-24 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSavePriceOverrideKey(key, draftNum)}
                            className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSavePriceOverrideKey(key, null)}
                            aria-label={`Delete price override ${key}`}
                            className="rounded p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Saved Custom Project Types */}
          {customProjectTypes.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">
                Saved Custom Project Type Templates
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {customProjectTypes.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-start justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{tpl.name}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {tpl.customFields.length} custom fields · {tpl.personStatuses.length} person statuses
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteCustomProjectType(tpl.id)}
                      aria-label={`Delete ${tpl.name}`}
                      className="text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* SECTION 2: All Accounts (Filter, Online Session Reset, Edit Roles/Add-ons/Comps, Delete Account) */}
      {section === 'accounts' && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-slate-700" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                All User Accounts ({filteredUsers.length} shown of {allUsers.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" aria-hidden="true" />
                <input
                  type="text"
                  value={accountSearch}
                  onChange={(e) => setAccountSearch(e.target.value)}
                  placeholder="Search name or email..."
                  className="min-h-[34px] rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900"
                />
              </div>

              <select
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value as AccountFilter)}
                aria-label="Filter accounts"
                className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
              >
                <option value="all">All Accounts</option>
                <option value="shliach">Shliach Accounts</option>
                <option value="volunteer">Volunteer Accounts</option>
                <option value="admin">Admins</option>
                <option value="comped">Comped Free Grants</option>
                <option value="online">Signed In Right Now</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                  <th className="px-5 py-3">Account &amp; Session</th>
                  <th className="px-4 py-3">Account Type</th>
                  <th className="px-4 py-3">Plan &amp; Add-Ons</th>
                  <th className="px-4 py-3">Rate Card</th>
                  <th className="px-5 py-3 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isEditing = editingUid === u.uid;
                  const activeSess = sessionMap[u.uid];
                  const isSelf = u.uid === currentAdminUid;

                  return (
                    <tr key={u.uid} className="hover:bg-slate-50 align-top">
                      <td className="px-5 py-3.5">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editDisplayName}
                            onChange={(e) => setEditDisplayName(e.target.value)}
                            className="w-full max-w-[220px] rounded border border-slate-300 px-2 py-1 text-xs text-slate-900 mb-1"
                          />
                        ) : (
                          <p className="font-semibold text-slate-900">
                            {u.displayName} {isSelf ? '(You)' : ''}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500">{u.email}</p>
                        {activeSess ? (
                          <div className="mt-1.5 flex items-center gap-2 text-[11px] text-emerald-700 font-medium">
                            <span>Signed In · {activeSess.deviceLabel}</span>
                            <button
                              type="button"
                              onClick={() => void onResetUserSession(u.uid)}
                              title="Force sign out this active session"
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <LogOut className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>Reset Session</span>
                            </button>
                          </div>
                        ) : (
                          <p className="mt-1 text-[11px] text-slate-400">Signed out</p>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        {isEditing ? (
                          <select
                            value={editRole}
                            onChange={(e) => setEditRole(e.target.value as UserRole)}
                            className="min-h-[32px] rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            <option value="shliach">Shliach (Organizer)</option>
                            <option value="volunteer">Volunteer (Field Driver)</option>
                            <option value="admin">Admin (Full Control)</option>
                          </select>
                        ) : (
                          <span
                            className={`font-semibold ${
                              u.role === 'admin'
                                ? 'text-indigo-700'
                                : u.role === 'shliach'
                                ? 'text-sky-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {u.role === 'admin'
                              ? 'Admin'
                              : u.role === 'shliach'
                              ? 'Shliach'
                              : 'Volunteer'}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        {isEditing ? (
                          <div className="space-y-1.5 max-w-[230px]">
                            <select
                              value={editPlan}
                              onChange={(e) => setEditPlan(e.target.value as PlanTier)}
                              className="w-full min-h-[30px] rounded border border-slate-300 bg-white px-2 py-0.5 text-xs"
                            >
                              <option value="starter">Starters ($0/mo)</option>
                              <option value="growth">Small Community ($19/mo)</option>
                              <option value="pro_plus">Average Community ($39/mo)</option>
                              <option value="enterprise">Large Community ($79/mo)</option>
                            </select>

                            <div className="grid grid-cols-3 gap-1 text-[10px]">
                              <label className="block">
                                <span className="text-slate-500">+Projects</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={editExtraProjects}
                                  onChange={(e) => setEditExtraProjects(e.target.value)}
                                  className="w-full rounded border border-slate-300 px-1.5 py-0.5 font-mono"
                                />
                              </label>
                              <label className="block">
                                <span className="text-slate-500">+Stops</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={editExtraStops}
                                  onChange={(e) => setEditExtraStops(e.target.value)}
                                  className="w-full rounded border border-slate-300 px-1.5 py-0.5 font-mono"
                                />
                              </label>
                              <label className="block">
                                <span className="text-slate-500">+Vols</span>
                                <input
                                  type="number"
                                  min="0"
                                  value={editExtraVolunteers}
                                  onChange={(e) => setEditExtraVolunteers(e.target.value)}
                                  className="w-full rounded border border-slate-300 px-1.5 py-0.5 font-mono"
                                />
                              </label>
                            </div>

                            <label className="flex items-center gap-1.5 text-[11px] text-slate-700">
                              <input
                                type="checkbox"
                                checked={editComped}
                                onChange={(e) => setEditComped(e.target.checked)}
                              />
                              <span>Free / Comped ($0)</span>
                            </label>
                            {editComped && (
                              <input
                                type="text"
                                value={editCompReason}
                                onChange={(e) => setEditCompReason(e.target.value)}
                                placeholder="Comp reason..."
                                className="w-full rounded border border-slate-300 px-2 py-0.5 text-[11px]"
                              />
                            )}
                          </div>
                        ) : (
                          <div>
                            <span className="font-medium text-slate-900">
                              {u.plan === 'starter'
                                ? 'Starters'
                                : u.plan === 'growth'
                                ? 'Small Community'
                                : u.plan === 'pro_plus'
                                ? 'Average Community'
                                : 'Large Community'}
                            </span>
                            {u.compedAccess && (
                              <span className="ml-2 text-emerald-700 font-medium">
                                · Free Grant {u.compedReason ? `(${u.compedReason})` : ''}
                              </span>
                            )}
                            {((u.extraProjects ?? 0) > 0 ||
                              (u.extraStopsPerRoute ?? 0) > 0 ||
                              (u.extraVolunteers ?? 0) > 0) && (
                              <p className="mt-0.5 font-mono text-[11px] text-indigo-700">
                                Add-ons: +{u.extraProjects ?? 0} proj · +{u.extraStopsPerRoute ?? 0} stops · +{u.extraVolunteers ?? 0} vol
                              </p>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 font-mono text-[11px] text-slate-600 tabular-nums">
                        {isEditing ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.25"
                              min="0"
                              value={editBaseDollars}
                              onChange={(e) => setEditBaseDollars(e.target.value)}
                              aria-label="Base fee"
                              className="w-14 rounded border border-slate-300 px-1.5 py-0.5"
                            />
                            <span>/</span>
                            <input
                              type="number"
                              step="0.05"
                              min="0"
                              value={editMileDollars}
                              onChange={(e) => setEditMileDollars(e.target.value)}
                              aria-label="Mile rate"
                              className="w-14 rounded border border-slate-300 px-1.5 py-0.5"
                            />
                            <span>/</span>
                            <input
                              type="number"
                              step="0.25"
                              min="0"
                              value={editStopDollars}
                              onChange={(e) => setEditStopDollars(e.target.value)}
                              aria-label="Stop rate"
                              className="w-14 rounded border border-slate-300 px-1.5 py-0.5"
                            />
                          </div>
                        ) : (
                          <span>
                            {formatCents(u.baseFeeCents)} · {formatCents(u.ratePerMileCents)}/mi · {formatCents(u.ratePerStopCents)}/stop
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              disabled={savingUser}
                              onClick={() => void handleSaveUser(u)}
                              className="min-h-[30px] rounded bg-slate-900 px-3 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingUid(null)}
                              className="min-h-[30px] rounded border border-slate-300 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => onImpersonateUser(u)}
                                title={`Log into ${u.email}'s account`}
                                className="min-h-[30px] inline-flex items-center gap-1 rounded border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                              >
                                <LogIn className="h-3 w-3" aria-hidden="true" />
                                <span>Log In</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleQuickGrantFree(u)}
                              className="min-h-[30px] inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                            >
                              <Gift className="h-3 w-3" aria-hidden="true" />
                              <span>Give Free</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditingUser(u)}
                              className="min-h-[30px] inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <KeyRound className="h-3 w-3" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            {!isSelf && (
                              confirmDeleteUid === u.uid ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void onDeleteUserAccount(u.uid);
                                      setConfirmDeleteUid(null);
                                    }}
                                    className="min-h-[30px] rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUid(null)}
                                    className="min-h-[30px] rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 cursor-pointer"
                                  >
                                    No
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUid(u.uid)}
                                  aria-label={`Delete account ${u.email}`}
                                  className="min-h-[30px] inline-flex items-center justify-center rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </button>
                              )
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SECTION 3: Cross-Account Records & Full Activity History */}
      {section === 'records' && (
        <div className="space-y-8">
          {/* Cross-Account Records Browser (Delete / Inspect Anything) */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-slate-700" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Cross-Account Data Explorer (Inspect &amp; Delete Any Account Record)
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" aria-hidden="true" />
                  <input
                    type="text"
                    value={recordSearch}
                    onChange={(e) => setRecordSearch(e.target.value)}
                    placeholder="Filter by title, stop, or email..."
                    className="min-h-[34px] rounded-md border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Category switcher */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-5 py-2.5">
              {(
                [
                  { id: 'projects', label: `Projects (${allProjects.length})` },
                  { id: 'routes', label: `Routes (${allRoutes.length})` },
                  { id: 'volunteers', label: `Volunteers (${allVolunteers.length})` },
                  { id: 'charges', label: `Charges (${allCharges.length})` },
                  { id: 'reports', label: `Check-Ins (${allReports.length})` },
                ] as Array<{ id: RecordCategory; label: string }>
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setRecordCat(c.id);
                    setConfirmDeleteRecordId(null);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    recordCat === c.id
                      ? 'bg-indigo-700 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
              {recordCat === 'projects' &&
                allProjects
                  .filter((p) => {
                    if (!qRec) return true;
                    const owner = userEmailMap[p.ownerUid] || '';
                    return (
                      p.name.toLowerCase().includes(qRec) || owner.toLowerCase().includes(qRec)
                    );
                  })
                  .map((p) => (
                    <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                      <div>
                        <p className="font-semibold text-slate-900">{p.name}</p>
                        <p className="text-[11px] text-slate-500">
                          Owner: {userEmailMap[p.ownerUid] || p.ownerUid} · Type: {p.projectTypeName || 'Standard'} · Status: {p.status}
                        </p>
                      </div>
                      {confirmDeleteRecordId === p.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteProject(p.id);
                              setConfirmDeleteRecordId(null);
                            }}
                            className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Confirm Delete Project
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRecordId(null)}
                            className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRecordId(p.id)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  ))}

              {recordCat === 'routes' &&
                allRoutes
                  .filter((r) => {
                    if (!qRec) return true;
                    const owner = userEmailMap[r.ownerUid] || '';
                    return (
                      r.title.toLowerCase().includes(qRec) ||
                      owner.toLowerCase().includes(qRec) ||
                      (r.assignedVolunteerEmail || '').toLowerCase().includes(qRec)
                    );
                  })
                  .map((r) => (
                    <div key={r.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                      <div>
                        <p className="font-semibold text-slate-900">{r.title}</p>
                        <p className="text-[11px] text-slate-500">
                          Owner: {userEmailMap[r.ownerUid] || r.ownerUid} · {r.stopsCount} stops · {r.status}
                          {r.assignedVolunteerName ? ` · Assigned: ${r.assignedVolunteerName}` : ''}
                        </p>
                      </div>
                      {confirmDeleteRecordId === r.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteRoute(r);
                              setConfirmDeleteRecordId(null);
                            }}
                            className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Confirm Delete Route
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRecordId(null)}
                            className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRecordId(r.id)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  ))}

              {recordCat === 'volunteers' &&
                allVolunteers
                  .filter((v) => {
                    if (!qRec) return true;
                    const owner = userEmailMap[v.ownerUid] || '';
                    return (
                      v.name.toLowerCase().includes(qRec) ||
                      v.email.toLowerCase().includes(qRec) ||
                      owner.toLowerCase().includes(qRec)
                    );
                  })
                  .map((v) => (
                    <div key={v.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {v.name} ({v.email})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Owner: {userEmailMap[v.ownerUid] || v.ownerUid} · {v.vehicleType} · {v.active ? 'Active' : 'Paused'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteVolunteer(v.id)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  ))}

              {recordCat === 'charges' &&
                allCharges
                  .filter((c) => {
                    if (!qRec) return true;
                    const owner = userEmailMap[c.ownerUid] || '';
                    return (
                      c.routeTitle.toLowerCase().includes(qRec) ||
                      c.clientName.toLowerCase().includes(qRec) ||
                      owner.toLowerCase().includes(qRec)
                    );
                  })
                  .map((c) => (
                    <div key={c.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {c.routeTitle} — {c.clientName} ({formatCents(c.amountCents)})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Owner: {userEmailMap[c.ownerUid] || c.ownerUid} · Status: {c.status}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteCharge(c.id)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  ))}

              {recordCat === 'reports' &&
                allReports
                  .filter((rep) => {
                    if (!qRec) return true;
                    const owner = userEmailMap[rep.ownerUid] || '';
                    return (
                      rep.stopLabel.toLowerCase().includes(qRec) ||
                      rep.stopAddress.toLowerCase().includes(qRec) ||
                      rep.volunteerName.toLowerCase().includes(qRec) ||
                      owner.toLowerCase().includes(qRec)
                    );
                  })
                  .map((rep) => (
                    <div key={rep.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {rep.stopLabel} — {rep.volunteerName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {rep.stopAddress} · Owner: {userEmailMap[rep.ownerUid] || rep.ownerUid} · {formatTs(rep.checkedInAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteCheckInReport(rep.id)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  ))}
            </div>
          </section>

          {/* Full Activity History Log */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-slate-700" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Full Workspace Activity History ({filteredLogs.length})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search user, action, or item..."
                  className="min-h-[34px] rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900"
                />
                <select
                  value={historyTypeFilter}
                  onChange={(e) => setHistoryTypeFilter(e.target.value as 'all' | ActivityEntityType)}
                  aria-label="Filter activity history type"
                  className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                >
                  <option value="all">All Types</option>
                  <option value="project">Projects</option>
                  <option value="route">Routes</option>
                  <option value="stop">Stops</option>
                  <option value="contact">Contacts</option>
                  <option value="list">Contact Lists</option>
                  <option value="volunteer">Volunteers</option>
                  <option value="charge">Billing Charges</option>
                  <option value="checkin">Check-Ins</option>
                  <option value="promo">Promo Codes</option>
                  <option value="account">Accounts</option>
                  <option value="settings">Settings &amp; Edit Mode</option>
                </select>
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No activity logs match your filter yet. Create, edit, or delete records to build history.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                      <th className="px-5 py-2.5">When</th>
                      <th className="px-4 py-2.5">Actor</th>
                      <th className="px-4 py-2.5">Type &amp; Action</th>
                      <th className="px-4 py-2.5">Item &amp; Details</th>
                      <th className="px-5 py-2.5 text-right">Delete</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="px-5 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {formatTs(log.createdAt)}
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-900">{log.actorName}</p>
                          {log.actorEmail && (
                            <p className="text-[11px] text-slate-500">{log.actorEmail}</p>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="font-semibold text-indigo-800 uppercase text-[10px]">
                            {log.entityType}
                          </span>
                          <p className="text-slate-700">{log.action}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-900">{log.entityLabel}</p>
                          {log.details && <p className="text-[11px] text-slate-500">{log.details}</p>}
                        </td>
                        <td className="px-5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => void onDeleteActivityLog(log.id)}
                            aria-label={`Delete history entry ${log.entityLabel}`}
                            className="inline-flex items-center justify-center rounded p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
