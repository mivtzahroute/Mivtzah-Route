import { useMemo, useState } from 'react';
import {
  ACCESS_TAG_LABELS,
  ActivityEntityType,
  ActivityLog,
  CHECK_IN_OUTCOME_LABELS,
  CheckInReport,
} from '../types/app';
import { EditableText } from './AdminEditable';
import {
  CheckCircle2,
  Clock,
  Download,
  History,
  KeyRound,
  Search,
  Trash2,
} from 'lucide-react';

interface HistoryPageViewProps {
  isAdmin: boolean;
  activityLogs: ActivityLog[];
  reports: CheckInReport[];
  onDeleteActivityLog: (logId: string) => Promise<void>;
  onDeleteCheckInReport: (checkinId: string) => Promise<void>;
}

const ENTITY_FILTERS: Array<{ id: 'all' | ActivityEntityType; label: string }> = [
  { id: 'all', label: 'All Activity' },
  { id: 'checkin', label: 'Check-Ins' },
  { id: 'route', label: 'Routes' },
  { id: 'stop', label: 'Stops' },
  { id: 'contact', label: 'Contacts' },
  { id: 'project', label: 'Projects' },
  { id: 'volunteer', label: 'Volunteers' },
  { id: 'charge', label: 'Billing' },
  { id: 'account', label: 'Accounts' },
];

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (ts instanceof Date) {
    return Number.isNaN(ts.getTime()) ? 'Recent' : ts.toLocaleString();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? String(ts) : d.toLocaleString();
  }
  if (typeof ts === 'object' && ts !== null) {
    const obj = ts as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        return obj.toDate().toLocaleString();
      } catch {
        // fall through to seconds check
      }
    }
    if (typeof obj.seconds === 'number') {
      return new Date(obj.seconds * 1000).toLocaleString();
    }
  }
  return 'Recent';
}

export function HistoryPageView({
  isAdmin,
  activityLogs,
  reports,
  onDeleteActivityLog,
  onDeleteCheckInReport,
}: HistoryPageViewProps) {
  const [viewMode, setViewMode] = useState<'activity' | 'visits'>('activity');
  const [entityFilter, setEntityFilter] = useState<'all' | ActivityEntityType>('all');
  const [search, setSearch] = useState('');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activityLogs.filter((log) => {
      if (entityFilter !== 'all' && log.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.entityLabel.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        (log.details || '').toLowerCase().includes(q)
      );
    });
  }, [activityLogs, entityFilter, search]);

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (!q) return true;
      return (
        r.stopLabel.toLowerCase().includes(q) ||
        r.stopAddress.toLowerCase().includes(q) ||
        r.routeTitle.toLowerCase().includes(q) ||
        r.volunteerName.toLowerCase().includes(q) ||
        (r.personStatus || '').toLowerCase().includes(q) ||
        (r.note || '').toLowerCase().includes(q)
      );
    });
  }, [reports, search]);

  function exportHistoryCsv() {
    const rows =
      viewMode === 'activity'
        ? [
            ['Time', 'User', 'Action', 'Type', 'Item', 'Details'],
            ...filteredLogs.map((l) => [
              formatTimestamp(l.createdAt),
              l.actorName,
              l.action,
              l.entityType,
              l.entityLabel,
              l.details || '',
            ]),
          ]
        : [
            ['Time', 'Person / Stop', 'Address', 'Route', 'Volunteer', 'Outcome', 'Status', 'Gate Code', 'Fields', 'Note'],
            ...filteredReports.map((r) => [
              formatTimestamp(r.checkedInAt),
              r.stopLabel,
              r.stopAddress,
              r.routeTitle,
              r.volunteerName,
              r.outcome ? CHECK_IN_OUTCOME_LABELS[r.outcome] : '',
              r.personStatus || '',
              r.gateCode || '',
              r.customFieldValues
                ? Object.entries(r.customFieldValues)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' | ')
                : '',
              r.note || '',
            ]),
          ];

    const csv = rows
      .map((row) =>
        row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
      )
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mivtzah-${viewMode}-history.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-[1440px] px-3 sm:px-6 py-5 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
              <History className="h-4 w-4" aria-hidden="true" />
            </span>
            <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
              <EditableText textKey="history_title" defaultText="Activity & Visit History" />
            </h1>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            <EditableText
              textKey="history_subtitle"
              defaultText="Track every route update, check-in visit, custom field mark-down, and account change in one place."
            />
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('activity')}
              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                viewMode === 'activity'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <EditableText textKey="history_tab_activity" defaultText="Activity Log" /> ({activityLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('visits')}
              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                viewMode === 'visits'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <EditableText textKey="history_tab_visits" defaultText="Visit Reports" /> ({reports.length})
            </button>
          </div>

          <button
            type="button"
            onClick={exportHistoryCsv}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <EditableText textKey="history_export_csv_btn" defaultText="Export CSV" />
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            <EditableText textKey="history_stat_events" defaultText="Total Events" />
          </p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {activityLogs.length}
          </p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-700">
            <EditableText textKey="history_stat_checkins" defaultText="Visit Check-Ins" />
          </p>
          <p className="mt-1 font-mono text-xl font-semibold text-emerald-900 tabular-nums">
            {reports.length}
          </p>
        </div>
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-indigo-700">
            <EditableText textKey="history_stat_routes" defaultText="Route Actions" />
          </p>
          <p className="mt-1 font-mono text-xl font-semibold text-indigo-900 tabular-nums">
            {activityLogs.filter((l) => l.entityType === 'route' || l.entityType === 'stop').length}
          </p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-amber-800">
            <EditableText textKey="history_stat_gates" defaultText="Saved Gate Codes" />
          </p>
          <p className="mt-1 font-mono text-xl font-semibold text-amber-950 tabular-nums">
            {reports.filter((r) => Boolean(r.gateCode)).length}
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              viewMode === 'activity'
                ? 'Search actions, people, routes, accounts...'
                : 'Search person, address, route, volunteer, status...'
            }
            aria-label="Search history"
            className="w-full min-h-[38px] rounded-md border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900"
          />
        </div>

        {viewMode === 'activity' && (
          <div className="flex flex-wrap gap-1.5">
            {ENTITY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setEntityFilter(f.id)}
                className={`min-h-[30px] rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  entityFilter === f.id
                    ? 'border-indigo-700 bg-indigo-700 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <EditableText textKey={`history_filter_${f.id}`} defaultText={f.label} />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Content List */}
      {viewMode === 'activity' ? (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          {filteredLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              <EditableText
                textKey="history_empty_activity"
                defaultText="No activity log entries match your current filter."
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredLogs.map((log) => (
                <li
                  key={log.id}
                  className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                        {log.entityType}
                      </span>
                      <span className="text-xs font-semibold text-slate-900">
                        {log.actorName}
                      </span>
                      <span className="text-xs text-slate-600">{log.action}</span>
                      <span className="text-xs font-medium text-indigo-800 truncate">
                        {log.entityLabel}
                      </span>
                    </div>
                    {log.details && (
                      <p className="text-[11px] text-slate-500">{log.details}</p>
                    )}
                    <p className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>{formatTimestamp(log.createdAt)}</span>
                    </p>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void onDeleteActivityLog(log.id)}
                      aria-label={`Delete log ${log.entityLabel}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          {filteredReports.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              <EditableText
                textKey="history_empty_visits"
                defaultText="No visit check-in reports found yet."
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredReports.map((rep) => {
                const customEntries = rep.customFieldValues
                  ? Object.entries(rep.customFieldValues)
                  : [];
                return (
                  <li
                    key={rep.id}
                    className="flex items-start justify-between gap-3 px-4 py-3.5 hover:bg-slate-50"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2
                          className={`h-4 w-4 shrink-0 ${
                            rep.outcome === 'moved'
                              ? 'text-red-600'
                              : rep.outcome === 'come_back'
                              ? 'text-amber-600'
                              : 'text-emerald-600'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold text-slate-900">
                          {rep.stopLabel}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          · {rep.routeTitle}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-600">{rep.stopAddress}</p>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {rep.outcome && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-800">
                            {CHECK_IN_OUTCOME_LABELS[rep.outcome]}
                          </span>
                        )}
                        {rep.personStatus && (
                          <span className="rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-800">
                            {rep.personStatus}
                          </span>
                        )}
                        {rep.accessTag && rep.accessTag !== 'none' && (
                          <span className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-900">
                            {ACCESS_TAG_LABELS[rep.accessTag]}
                          </span>
                        )}
                        {rep.gateCode && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-2 py-0.5 font-mono font-semibold text-amber-950">
                            <KeyRound className="h-3 w-3" aria-hidden="true" />#{rep.gateCode}
                          </span>
                        )}
                      </div>

                      {customEntries.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {customEntries.map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700"
                            >
                              <strong className="font-medium text-slate-900">{k}:</strong> {v}
                            </span>
                          ))}
                        </div>
                      )}

                      {rep.note && (
                        <p className="text-[11px] italic text-slate-600">"{rep.note}"</p>
                      )}

                      <p className="font-mono text-[10px] text-slate-400">
                        By {rep.volunteerName} · {formatTimestamp(rep.checkedInAt)}
                      </p>
                    </div>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => void onDeleteCheckInReport(rep.id)}
                        aria-label={`Delete report for ${rep.stopLabel}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
