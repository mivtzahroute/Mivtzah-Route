import { FormEvent, useMemo, useState } from 'react';
import {
  ACCESS_TAG_LABELS,
  AccessDetailTag,
  ActivityLog,
  CHECK_IN_OUTCOME_LABELS,
  CheckInOutcome,
  CheckInReport,
  Project,
  RoutePlan,
  VehicleType,
  Volunteer,
} from '../types/app';
import { EditableText } from './AdminEditable';
import {
  AlertTriangle,
  Download,
  History,
  KeyRound,
  Pencil,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';

interface VolunteersReportsViewProps {
  isAdmin: boolean;
  isVolunteerMode?: boolean;
  projects: Project[];
  routes: RoutePlan[];
  volunteers: Volunteer[];
  reports: CheckInReport[];
  activityLogs: ActivityLog[];
  onCreateVolunteer: (payload: {
    name: string;
    email: string;
    phone: string;
    vehicleType: VehicleType;
  }) => Promise<void>;
  onUpdateVolunteer: (
    volunteerId: string,
    updates: {
      name: string;
      email: string;
      phone?: string;
      vehicleType: VehicleType;
      active: boolean;
    }
  ) => Promise<void>;
  onToggleVolunteerActive: (volunteerId: string, active: boolean) => Promise<void>;
  onDeleteVolunteer: (volunteerId: string) => Promise<void>;
  onUpdateCheckInReport: (
    checkinId: string,
    updates: {
      outcome?: CheckInOutcome;
      personStatus?: string;
      accessTag?: AccessDetailTag;
      gateCode?: string;
      note?: string;
    }
  ) => Promise<void>;
  onDeleteCheckInReport: (checkinId: string) => Promise<void>;
  onDeleteActivityLog: (logId: string) => Promise<void>;
}

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? ts : d.toLocaleString();
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts) {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  return 'Recorded';
}

export function VolunteersReportsView({
  isAdmin,
  isVolunteerMode = false,
  projects,
  routes,
  volunteers,
  reports,
  activityLogs,
  onCreateVolunteer,
  onUpdateVolunteer,
  onToggleVolunteerActive,
  onDeleteVolunteer,
  onUpdateCheckInReport,
  onDeleteCheckInReport,
  onDeleteActivityLog,
}: VolunteersReportsViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit volunteer state
  const [editingVolId, setEditingVolId] = useState<string | null>(null);
  const [editVolName, setEditVolName] = useState('');
  const [editVolEmail, setEditVolEmail] = useState('');
  const [editVolPhone, setEditVolPhone] = useState('');
  const [editVolActive, setEditVolActive] = useState(true);

  // Edit check-in report (Admin)
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [editRepOutcome, setEditRepOutcome] = useState<CheckInOutcome>('completed');
  const [editRepStatus, setEditRepStatus] = useState('');
  const [editRepAccess, setEditRepAccess] = useState<AccessDetailTag>('none');
  const [editRepGate, setEditRepGate] = useState('');
  const [editRepNote, setEditRepNote] = useState('');

  const [filterProjectId, setFilterProjectId] = useState<string>('all');
  const [filterRouteId, setFilterRouteId] = useState<string>('all');
  const [filterAlertType, setFilterAlertType] = useState<
    'all' | 'moved' | 'come_back' | 'left_by_door'
  >('all');
  const [historyFilterType, setHistoryFilterType] = useState<string>('all');

  const movedReports = useMemo(
    () => reports.filter((r) => r.outcome === 'moved' || r.accessTag === 'moved'),
    [reports]
  );

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (filterProjectId !== 'all' && r.projectId !== filterProjectId) return false;
      if (filterRouteId !== 'all' && r.routeId !== filterRouteId) return false;
      if (filterAlertType === 'moved' && r.outcome !== 'moved' && r.accessTag !== 'moved')
        return false;
      if (filterAlertType === 'come_back' && r.outcome !== 'come_back') return false;
      if (filterAlertType === 'left_by_door' && r.outcome !== 'left_by_door') return false;
      return true;
    });
  }, [reports, filterProjectId, filterRouteId, filterAlertType]);

  const filteredLogs = useMemo(() => {
    if (historyFilterType === 'all') return activityLogs;
    return activityLogs.filter((l) => l.entityType === historyFilterType);
  }, [activityLogs, historyFilterType]);

  const personStatusBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredReports.forEach((r) => {
      const label =
        r.personStatus || (r.outcome ? CHECK_IN_OUTCOME_LABELS[r.outcome] : 'Completed');
      counts[label] = (counts[label] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [filteredReports]);

  const summaryStats = useMemo(() => {
    const scopedRoutes =
      filterProjectId === 'all' ? routes : routes.filter((r) => r.projectId === filterProjectId);
    const totalStops = scopedRoutes.reduce((acc, r) => acc + r.stopsCount, 0);
    const checkedStops = scopedRoutes.reduce((acc, r) => acc + r.checkedInCount, 0);
    const totalMiles = scopedRoutes.reduce((acc, r) => acc + r.distanceMeters / 1609.344, 0);
    const completionPct = totalStops > 0 ? Math.round((checkedStops / totalStops) * 100) : 0;
    return {
      routeCount: scopedRoutes.length,
      totalStops,
      checkedStops,
      totalMiles,
      completionPct,
    };
  }, [routes, filterProjectId]);

  async function handleAddVolunteer(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    setCreating(true);
    try {
      await onCreateVolunteer({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        vehicleType: 'Sedan',
      });
      setName('');
      setEmail('');
      setPhone('');
    } finally {
      setCreating(false);
    }
  }

  function startEditVolunteer(v: Volunteer) {
    setEditingVolId(v.id);
    setEditVolName(v.name);
    setEditVolEmail(v.email);
    setEditVolPhone(v.phone || '');
    setEditVolActive(v.active);
  }

  async function saveVolunteerEdit(v: Volunteer) {
    await onUpdateVolunteer(v.id, {
      name: editVolName.trim() || v.name,
      email: editVolEmail.trim() || v.email,
      phone: editVolPhone.trim(),
      vehicleType: v.vehicleType || 'Sedan',
      active: editVolActive,
    });
    setEditingVolId(null);
  }

  function startEditReport(rep: CheckInReport) {
    setEditingReportId(rep.id);
    setEditRepOutcome(rep.outcome || 'completed');
    setEditRepStatus(rep.personStatus || '');
    setEditRepAccess(rep.accessTag || 'none');
    setEditRepGate(rep.gateCode || '');
    setEditRepNote(rep.note || '');
  }

  async function saveReportEdit(rep: CheckInReport) {
    await onUpdateCheckInReport(rep.id, {
      outcome: editRepOutcome,
      personStatus: editRepStatus.trim(),
      accessTag: editRepAccess,
      gateCode: editRepGate.trim(),
      note: editRepNote.trim(),
    });
    setEditingReportId(null);
  }

  function exportReportsCsv() {
    const header = [
      'Timestamp',
      'Route',
      'Stop Label',
      'Address',
      'Volunteer',
      'Outcome',
      'Person Status',
      'Project Fields',
      'Future Access',
      'Gate Code',
      'Note',
    ];
    const lines = filteredReports.map((r) => {
      const fieldsStr = r.customFieldValues
        ? Object.entries(r.customFieldValues)
            .map(([k, v]) => `${k}: ${v}`)
            .join('; ')
        : '';
      return [
        formatTimestamp(r.checkedInAt),
        r.routeTitle,
        r.stopLabel,
        r.stopAddress,
        r.volunteerName,
        r.outcome ? CHECK_IN_OUTCOME_LABELS[r.outcome] : 'Delivered / Completed',
        r.personStatus || '',
        fieldsStr,
        r.accessTag ? ACCESS_TAG_LABELS[r.accessTag] : 'Standard Access',
        r.gateCode || '',
        r.note || '',
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',');
    });
    const csv = [header.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mivtzah-checkin-reports-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-8 space-y-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            {isVolunteerMode ? (
              <EditableText
                textKey="volunteers_title_vol"
                defaultText="My Check-Ins & Route History"
              />
            ) : (
              <EditableText
                textKey="volunteers_title_admin"
                defaultText="Volunteers, Reports & History"
              />
            )}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isVolunteerMode ? (
              <EditableText
                textKey="volunteers_sub_vol"
                defaultText="Review your check-in history, gate codes, and completed stops."
              />
            ) : (
              <EditableText
                textKey="volunteers_sub_admin"
                defaultText="Manage volunteers, view full workspace & check-in history, edit entries, and export CSV reports."
              />
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={exportReportsCsv}
          disabled={filteredReports.length === 0}
          className="min-h-[40px] inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <EditableText textKey="volunteers_export_btn" defaultText="Export CSV Report" />
        </button>
      </div>

      {/* Moved Address Notifications Banner */}
      {movedReports.length > 0 && (
        <section role="alert" className="rounded-lg border border-red-200 bg-red-50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 text-red-700 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-red-950">
                  <EditableText
                    textKey="volunteers_moved_title"
                    defaultText="Moved Address Notifications"
                  />{' '}
                  ({movedReports.length})
                </h2>
                <p className="mt-0.5 text-xs text-red-800">
                  <EditableText
                    textKey="volunteers_moved_sub"
                    defaultText="Field check-ins flagged the following contacts as moved or no longer at the address. Review and update your contact directory."
                  />
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFilterAlertType(filterAlertType === 'moved' ? 'all' : 'moved')}
              className="min-h-[34px] rounded border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-900 hover:bg-red-100 cursor-pointer"
            >
              {filterAlertType === 'moved' ? 'Show All Reports' : 'Filter Moved Only'}
            </button>
          </div>
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {movedReports.slice(0, 6).map((m) => (
              <li
                key={m.id}
                className="rounded border border-red-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <p className="font-semibold text-red-900">{m.stopLabel}</p>
                <p className="text-[11px] text-slate-600 truncate">{m.stopAddress}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Reported by {m.volunteerName} · {formatTimestamp(m.checkedInAt)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* KPI Metrics Row */}
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <dt className="text-xs text-slate-500">
            <EditableText textKey="volunteers_kpi_routes" defaultText="Routes Tracked" />
          </dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summaryStats.routeCount}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <dt className="text-xs text-slate-500">
            <EditableText textKey="volunteers_kpi_stops" defaultText="Stops Checked In" />
          </dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summaryStats.checkedStops} / {summaryStats.totalStops}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <dt className="text-xs text-slate-500">
            <EditableText textKey="volunteers_kpi_completion" defaultText="Completion Rate" />
          </dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {summaryStats.completionPct}%
          </dd>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <dt className="text-xs text-slate-500">
            <EditableText textKey="volunteers_kpi_mileage" defaultText="Total Route Mileage" />
          </dt>
          <dd className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summaryStats.totalMiles.toFixed(1)} mi
          </dd>
        </div>
      </dl>

      {/* Person Status Summary Bar */}
      {personStatusBreakdown.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
            <EditableText
              textKey="volunteers_status_breakdown_title"
              defaultText="What Happened by Person Status"
            />
          </h2>
          <div className="flex flex-wrap gap-6 text-xs">
            {personStatusBreakdown.map(([statusLabel, count]) => (
              <div key={statusLabel}>
                <span className="text-slate-500">{statusLabel}: </span>
                <strong className="font-mono text-slate-900 tabular-nums">{count}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Volunteer Accounts Directory (Shliach / Admin) */}
      {!isVolunteerMode && (
        <section
          aria-labelledby="volunteers-heading"
          className="grid grid-cols-1 gap-8 lg:grid-cols-12"
        >
          <div className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-6">
            <h2 id="volunteers-heading" className="text-base font-semibold text-slate-900">
              <EditableText textKey="volunteers_add_heading" defaultText="Add Volunteer Account" />
            </h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              <EditableText
                textKey="volunteers_add_sub"
                defaultText="When a volunteer signs in with their email under the Volunteer portal, they automatically see routes assigned to them."
                multiline
              />
            </p>
            <form onSubmit={handleAddVolunteer} className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="vol-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="vol-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Mendel Friedman"
                  className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="vol-email"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Volunteer Email (for Sign-In)
                </label>
                <input
                  id="vol-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="mendel@example.com"
                  className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="vol-phone"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Phone (Optional)
                </label>
                <input
                  id="vol-phone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="718-555-0182"
                  className="w-full min-h-[38px] rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-[#1D63ED] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={creating}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D63ED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1552CC] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{creating ? 'Saving...' : 'Register Volunteer'}</span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                <EditableText textKey="volunteers_roster_heading" defaultText="Volunteer Roster" />
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {volunteers.length} registered
              </span>
            </div>

            {volunteers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No volunteer accounts registered yet. Add your first volunteer on the left to assign routes.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                      <th className="px-5 py-3">Volunteer</th>
                      <th className="px-5 py-3">Assigned Routes</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Edit / Delete</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {volunteers.map((v) => {
                      const assignedCount = routes.filter(
                        (r) => r.assignedVolunteerEmail === v.email
                      ).length;
                      const isEditingVol = editingVolId === v.id;
                      return (
                        <tr key={v.id} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            {isEditingVol ? (
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  value={editVolName}
                                  onChange={(e) => setEditVolName(e.target.value)}
                                  className="w-40 rounded border border-slate-300 px-2 py-0.5 text-xs"
                                />
                                <input
                                  type="email"
                                  value={editVolEmail}
                                  onChange={(e) => setEditVolEmail(e.target.value)}
                                  className="w-40 rounded border border-slate-300 px-2 py-0.5 text-[11px]"
                                />
                                <input
                                  type="text"
                                  value={editVolPhone}
                                  onChange={(e) => setEditVolPhone(e.target.value)}
                                  placeholder="Phone"
                                  className="w-40 rounded border border-slate-300 px-2 py-0.5 text-[11px]"
                                />
                              </div>
                            ) : (
                              <>
                                <p className="font-medium text-slate-900">{v.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {v.email} {v.phone ? `· ${v.phone}` : ''}
                                </p>
                              </>
                            )}
                          </td>
                          <td className="px-5 py-3 font-mono tabular-nums text-slate-700">
                            {assignedCount}
                          </td>
                          <td className="px-5 py-3">
                            {isEditingVol ? (
                              <label className="inline-flex items-center gap-1.5 text-xs">
                                <input
                                  type="checkbox"
                                  checked={editVolActive}
                                  onChange={(e) => setEditVolActive(e.target.checked)}
                                />
                                <span>Active</span>
                              </label>
                            ) : (
                              <span
                                className={`font-medium ${
                                  v.active ? 'text-emerald-700' : 'text-slate-500'
                                }`}
                              >
                                {v.active ? 'Active' : 'Paused'}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right space-x-1.5 whitespace-nowrap">
                            {isEditingVol ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void saveVolunteerEdit(v)}
                                  className="min-h-[30px] rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingVolId(null)}
                                  className="min-h-[30px] rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void onToggleVolunteerActive(v.id, !v.active)}
                                  className="min-h-[30px] rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                                >
                                  {v.active ? 'Pause' : 'Activate'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => startEditVolunteer(v)}
                                  aria-label={`Edit ${v.name}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void onDeleteVolunteer(v.id)}
                                  aria-label={`Delete ${v.name}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Check-In Audit Log Table */}
      <section
        aria-labelledby="reports-heading"
        className="rounded-lg border border-slate-200 bg-white overflow-hidden"
      >
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-slate-700" aria-hidden="true" />
            <h2 id="reports-heading" className="text-sm font-semibold text-slate-900">
              <EditableText
                textKey="volunteers_checkin_history_heading"
                defaultText="Stop Check-In & Person Status History"
              />
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter reports by check-in outcome"
              value={filterAlertType}
              onChange={(e) =>
                setFilterAlertType(
                  e.target.value as 'all' | 'moved' | 'come_back' | 'left_by_door'
                )
              }
              className="min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
            >
              <option value="all">All Outcomes</option>
              <option value="moved">Moved Alerts Only</option>
              <option value="come_back">Come Back Later</option>
              <option value="left_by_door">Left by Door</option>
            </select>
            <select
              aria-label="Filter reports by project"
              value={filterProjectId}
              onChange={(e) => setFilterProjectId(e.target.value)}
              className="min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
            >
              <option value="all">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter reports by route"
              value={filterRouteId}
              onChange={(e) => setFilterRouteId(e.target.value)}
              className="min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
            >
              <option value="all">All Routes</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredReports.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No matching stop check-ins recorded yet. Open any route and check in at a stop to generate live reports.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                  <th className="px-5 py-3">Checked In</th>
                  <th className="px-5 py-3">Route &amp; Volunteer</th>
                  <th className="px-5 py-3">Stop &amp; Address</th>
                  <th className="px-5 py-3">Person Status &amp; Fields</th>
                  <th className="px-5 py-3">Future Access &amp; Note</th>
                  {isAdmin && <th className="px-5 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReports.map((rep) => {
                  const isMoved = rep.outcome === 'moved' || rep.accessTag === 'moved';
                  const customEntries = rep.customFieldValues
                    ? Object.entries(rep.customFieldValues)
                    : [];
                  const isEditingRep = editingReportId === rep.id;
                  return (
                    <tr key={rep.id} className={isMoved ? 'bg-red-50/40' : 'hover:bg-slate-50'}>
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                        {formatTimestamp(rep.checkedInAt)}
                      </td>
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{rep.routeTitle}</p>
                        <p className="text-[11px] text-slate-500">{rep.volunteerName}</p>
                      </td>
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{rep.stopLabel}</p>
                        <p className="text-[11px] text-slate-500">{rep.stopAddress}</p>
                      </td>
                      <td className="px-5 py-3">
                        {isEditingRep ? (
                          <div className="space-y-1">
                            <select
                              value={editRepOutcome}
                              onChange={(e) => setEditRepOutcome(e.target.value as CheckInOutcome)}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                            >
                              <option value="completed">Delivered / Completed</option>
                              <option value="left_by_door">Left by Door</option>
                              <option value="come_back">Come Back Later</option>
                              <option value="moved">Moved / Wrong Address</option>
                            </select>
                            <input
                              type="text"
                              value={editRepStatus}
                              onChange={(e) => setEditRepStatus(e.target.value)}
                              placeholder="Person status"
                              className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]"
                            />
                          </div>
                        ) : (
                          <>
                            <p
                              className={`font-medium ${
                                isMoved
                                  ? 'text-red-700'
                                  : rep.outcome === 'come_back'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {rep.personStatus ||
                                (rep.outcome ? CHECK_IN_OUTCOME_LABELS[rep.outcome] : 'Completed')}
                            </p>
                            {rep.outcome && (
                              <p className="text-[11px] text-slate-500">
                                {CHECK_IN_OUTCOME_LABELS[rep.outcome]}
                              </p>
                            )}
                            {customEntries.length > 0 && (
                              <p className="mt-1 text-[11px] text-slate-600">
                                {customEntries.map(([k, v]) => `${k}: ${v}`).join(' · ')}
                              </p>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {isEditingRep ? (
                          <div className="space-y-1">
                            <select
                              value={editRepAccess}
                              onChange={(e) => setEditRepAccess(e.target.value as AccessDetailTag)}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                            >
                              <option value="none">Standard Access</option>
                              <option value="locked_gate">Locked Gate</option>
                              <option value="backhouse">Backhouse</option>
                              <option value="buzzer">Buzzer</option>
                              <option value="moved">Moved</option>
                            </select>
                            <input
                              type="text"
                              value={editRepGate}
                              onChange={(e) => setEditRepGate(e.target.value)}
                              placeholder="Gate code"
                              className="w-full rounded border border-slate-300 px-2 py-1 font-mono text-[11px]"
                            />
                            <input
                              type="text"
                              value={editRepNote}
                              onChange={(e) => setEditRepNote(e.target.value)}
                              placeholder="Note"
                              className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]"
                            />
                          </div>
                        ) : (
                          <>
                            {rep.accessTag && rep.accessTag !== 'none' && (
                              <p
                                className={`font-medium ${
                                  rep.accessTag === 'moved' ? 'text-red-700' : 'text-amber-800'
                                }`}
                              >
                                {ACCESS_TAG_LABELS[rep.accessTag]}
                                {rep.gateCode && (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 font-mono text-slate-800">
                                    <KeyRound className="h-3 w-3" aria-hidden="true" />#
                                    {rep.gateCode}
                                  </span>
                                )}
                              </p>
                            )}
                            {rep.note && (
                              <p className="text-[11px] text-slate-600 mt-0.5">{rep.note}</p>
                            )}
                            {!rep.note && (!rep.accessTag || rep.accessTag === 'none') && '—'}
                          </>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-5 py-3 text-right whitespace-nowrap space-x-1">
                          {isEditingRep ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void saveReportEdit(rep)}
                                className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingReportId(null)}
                                className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditReport(rep)}
                                aria-label={`Edit report for ${rep.stopLabel}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteCheckInReport(rep.id)}
                                aria-label={`Delete report for ${rep.stopLabel}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Workspace Activity History Log */}
      {!isVolunteerMode && (
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-indigo-700" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                <EditableText
                  textKey="volunteers_activity_heading"
                  defaultText="Workspace Activity History"
                />{' '}
                ({filteredLogs.length})
              </h2>
            </div>
            <select
              value={historyFilterType}
              onChange={(e) => setHistoryFilterType(e.target.value)}
              aria-label="Filter activity history by type"
              className="min-h-[34px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
            >
              <option value="all">All Activity Types</option>
              <option value="project">Projects</option>
              <option value="route">Routes</option>
              <option value="stop">Stops</option>
              <option value="contact">Contacts</option>
              <option value="list">Contact Lists</option>
              <option value="volunteer">Volunteers</option>
              <option value="charge">Billing &amp; Charges</option>
              <option value="promo">Promo Codes</option>
              <option value="account">Accounts</option>
              <option value="settings">Settings &amp; Edits</option>
              <option value="checkin">Check-Ins</option>
            </select>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No activity history logged yet. Actions like creating, editing, and deleting records appear here automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                    <th className="px-5 py-2.5">When</th>
                    <th className="px-5 py-2.5">Actor</th>
                    <th className="px-5 py-2.5">Action</th>
                    <th className="px-5 py-2.5">Item &amp; Details</th>
                    <th className="px-5 py-2.5 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.slice(0, 80).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTimestamp(log.createdAt)}
                      </td>
                      <td className="px-5 py-2.5">
                        <p className="font-medium text-slate-900">{log.actorName}</p>
                        {log.actorEmail && (
                          <p className="text-[11px] text-slate-500">{log.actorEmail}</p>
                        )}
                      </td>
                      <td className="px-5 py-2.5">
                        <span className="font-medium text-indigo-800">{log.action}</span>
                        <span className="ml-1.5 text-[11px] text-slate-500">
                          ({log.entityType})
                        </span>
                      </td>
                      <td className="px-5 py-2.5">
                        <p className="font-medium text-slate-900">{log.entityLabel}</p>
                        {log.details && (
                          <p className="text-[11px] text-slate-500">{log.details}</p>
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void onDeleteActivityLog(log.id)}
                          aria-label={`Delete history entry ${log.entityLabel}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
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
      )}
    </div>
  );
}
