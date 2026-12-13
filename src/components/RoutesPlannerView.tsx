import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ACCESS_TAG_LABELS,
  AccessDetailTag,
  CHECK_IN_OUTCOME_LABELS,
  ContactList,
  Project,
  ProjectAssignedAddress,
  RoutePlan,
  RouteStatus,
  RouteStop,
  SavedAddress,
  TravelMode,
  Volunteer,
} from '../types/app';
import {
  ContactTraitFilter,
  DIETARY_OPTIONS,
  DietaryOption,
  EMPTY_TRAIT_FILTER,
  getDietaryTraits,
  hasActiveTraitFilters,
  hasMitzvahTrait,
  matchesContactTraitFilter,
  TriFilterMode,
} from '../lib/contactTraits';
import { AddressAutocompleteInput, SelectedAddressPayload } from './AddressAutocompleteInput';
import { RouteComputedResult, RouteMapWorkspace, StartLocationPoint } from './RouteMapWorkspace';
import { ProjectTypeLogo } from './MivtzahLogo';
import { EditableText } from './AdminEditable';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Filter,
  FolderPlus,
  KeyRound,
  LocateFixed,
  MapPin,
  Navigation,
  Pencil,
  Play,
  Plus,
  Route as RouteIcon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Split,
  Trash2,
  UserPlus,
  Users,
  Utensils,
  X,
} from 'lucide-react';

interface RoutesPlannerViewProps {
  isAdmin: boolean;
  isVolunteerMode?: boolean;
  currentUid: string;
  projects: Project[];
  activeProject: Project | null;
  onSelectProject: (projectId: string) => void;
  onBackToProjects?: () => void;
  onOpenProjectModal: (mode: 'create' | 'edit_type') => void;
  onDuplicateProject?: (project: Project) => Promise<void>;
  routes: RoutePlan[];
  activeRoute: RoutePlan | null;
  onSelectRoute: (routeId: string) => void;
  onCreateRoute: (title: string, travelMode: TravelMode) => Promise<void>;
  onUpdateRouteMeta: (
    routeId: string,
    updates: Partial<{
      title: string;
      areaLabel: string;
      travelMode: TravelMode;
      assignedVolunteerId: string;
      assignedVolunteerName: string;
      assignedVolunteerEmail: string;
      status: RouteStatus;
    }>
  ) => Promise<void>;
  onDeleteRoute: (route: RoutePlan) => Promise<void>;
  onDuplicateRouteToProject: (
    route: RoutePlan,
    targetProjectId: string,
    newTitle: string
  ) => Promise<void>;
  stops: RouteStop[];
  contactLists: ContactList[];
  savedAddresses: SavedAddress[];
  projectAssignedMap: Record<string, ProjectAssignedAddress>;
  onAddContactsToProject: (projectId: string, contactIds: string[]) => Promise<void>;
  onRemoveContactsFromProject: (projectId: string, contactIds: string[]) => Promise<void>;
  onAddProjectContactsToRoute: (
    contacts: SavedAddress[],
    targetRouteId: string | '__new__',
    newRouteTitle?: string
  ) => Promise<void>;
  volunteers: Volunteer[];
  defaultTravelMode: TravelMode;
  defaultServiceMinutes: number;
  startLocation: StartLocationPoint | null;
  onSetStartLocation: (loc: StartLocationPoint | null) => void;
  optimizeRequestNonce: number;
  onOptimizeFastestRoute: () => void;
  onOpenAutoDivide: () => void;
  onAutoDivideAreaContacts: (contacts: SavedAddress[], areaLabel: string) => void;
  onAddSingleStopToRoute: (payload: SelectedAddressPayload) => Promise<void>;
  onUpdateStopDetails: (
    routeId: string,
    stopId: string,
    updates: {
      label?: string;
      contactName?: string;
      serviceMinutes?: number;
      accessTag?: AccessDetailTag;
      gateCode?: string;
    }
  ) => Promise<void>;
  onRemoveStop: (stop: RouteStop) => Promise<void>;
  onMoveStop: (index: number, delta: -1 | 1) => Promise<void>;
  onBulkUpdateStopTime: (stopIds: string[], serviceMinutes: number) => Promise<void>;
  onOpenCheckIn: (stop: RouteStop) => void;
  onQuickMarkDone?: (stop: RouteStop) => Promise<void>;
  onOpenCustomFieldsModal?: () => void;
  onEnterDriveMode?: () => void;
  onRouteComputed: (result: RouteComputedResult) => void;
  onAddAreaContactsToRoute: (contacts: SavedAddress[], areaLabel: string) => Promise<void>;
  onCreateNewRouteFromArea: (contacts: SavedAddress[], areaLabel: string) => Promise<void>;
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0m';
  const totalMins = Math.round(seconds / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

function formatFinishClock(remainingSeconds: number): string {
  if (!remainingSeconds || remainingSeconds <= 0) return 'Done';
  const finishDate = new Date(Date.now() + remainingSeconds * 1000);
  return finishDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function cycleDietaryMode(current?: TriFilterMode): TriFilterMode {
  if (!current || current === 'any') return 'exclude';
  if (current === 'exclude') return 'only';
  return 'any';
}

export function RoutesPlannerView({
  isAdmin,
  isVolunteerMode = false,
  currentUid,
  projects,
  activeProject,
  onBackToProjects,
  onOpenProjectModal,
  onDuplicateProject,
  routes,
  activeRoute,
  onSelectRoute,
  onCreateRoute,
  onUpdateRouteMeta,
  onDeleteRoute,
  onDuplicateRouteToProject,
  stops,
  contactLists,
  savedAddresses,
  projectAssignedMap,
  onAddContactsToProject,
  onRemoveContactsFromProject,
  onAddProjectContactsToRoute,
  volunteers,
  defaultTravelMode,
  defaultServiceMinutes,
  startLocation,
  onSetStartLocation,
  optimizeRequestNonce,
  onOptimizeFastestRoute,
  onOpenAutoDivide,
  onAutoDivideAreaContacts,
  onAddSingleStopToRoute,
  onUpdateStopDetails,
  onRemoveStop,
  onMoveStop,
  onBulkUpdateStopTime,
  onOpenCheckIn,
  onQuickMarkDone,
  onOpenCustomFieldsModal,
  onEnterDriveMode,
  onRouteComputed,
  onAddAreaContactsToRoute,
  onCreateNewRouteFromArea,
}: RoutesPlannerViewProps) {
  const [paneTab, setPaneTab] = useState<'routes' | 'contacts'>('routes');
  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(null);
  const [pendingExpandAfterCreate, setPendingExpandAfterCreate] = useState(false);
  const [showNewRouteForm, setShowNewRouteForm] = useState(false);
  const [newRouteTitle, setNewRouteTitle] = useState('');
  const [newRouteMode, setNewRouteMode] = useState<TravelMode>(defaultTravelMode);
  const [creatingRoute, setCreatingRoute] = useState(false);
  const [navRequest, setNavRequest] = useState<{ stop: RouteStop; nonce: number } | null>(null);
  const [quickDoneStopId, setQuickDoneStopId] = useState<string | null>(null);
  const [gpsStartBusy, setGpsStartBusy] = useState(false);
  const [showStartInput, setShowStartInput] = useState(false);
  const [duplicatingProject, setDuplicatingProject] = useState(false);

  // Copy Route to Project state
  const [copyingRouteId, setCopyingRouteId] = useState<string | null>(null);
  const [copyTargetProjectId, setCopyTargetProjectId] = useState<string>('');
  const [copyNewTitle, setCopyNewTitle] = useState<string>('');
  const [copyBusy, setCopyBusy] = useState(false);

  // Project Contacts state
  const [projContactFilter, setProjContactFilter] = useState<'all' | 'unassigned' | 'assigned'>('all');
  const [projContactSearch, setProjContactSearch] = useState('');
  const [selectedProjContactIds, setSelectedProjContactIds] = useState<Record<string, boolean>>({});
  const [assignTargetRouteId, setAssignTargetRouteId] = useState<string>('__new__');
  const [assignNewRouteTitle, setAssignNewRouteTitle] = useState<string>('');
  const [assigningContactsBusy, setAssigningContactsBusy] = useState(false);

  // Add Contacts to Project Modal (with Smart Trait Filters: Exclude Gluten-Free, Has Tefillin, etc.)
  const [showAddContactsModal, setShowAddContactsModal] = useState(false);
  const [pickerListId, setPickerListId] = useState<string>('all');
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerFilter, setPickerFilter] = useState<ContactTraitFilter>(EMPTY_TRAIT_FILTER);
  const [pickerSelectedIds, setPickerSelectedIds] = useState<Record<string, boolean>>({});
  const [pickerBusy, setPickerBusy] = useState(false);

  // Auto-expand newly created route once it becomes active
  useEffect(() => {
    if (pendingExpandAfterCreate && activeRoute?.id) {
      setExpandedRouteId(activeRoute.id);
      setPendingExpandAfterCreate(false);
    }
  }, [pendingExpandAfterCreate, activeRoute?.id]);

  // Collapse if the expanded route was deleted
  useEffect(() => {
    if (expandedRouteId && !routes.some((r) => r.id === expandedRouteId)) {
      setExpandedRouteId(null);
    }
  }, [expandedRouteId, routes]);

  // Reset per-project UI when switching projects
  useEffect(() => {
    setExpandedRouteId(null);
    setShowNewRouteForm(false);
    setEditingRoute(false);
    setConfirmDeleteRoute(false);
    setCopyingRouteId(null);
    setSelectedProjContactIds({});
    setShowAddContactsModal(false);
  }, [activeProject?.id]);

  // Keep assignTargetRouteId valid for current project's routes
  useEffect(() => {
    if (routes.length > 0 && assignTargetRouteId !== '__new__' && !routes.some((r) => r.id === assignTargetRouteId)) {
      setAssignTargetRouteId(routes[0].id);
    }
  }, [routes, assignTargetRouteId]);

  // Edit Route state
  const [editingRoute, setEditingRoute] = useState(false);
  const [editRouteTitle, setEditRouteTitle] = useState('');
  const [editRouteArea, setEditRouteArea] = useState('');
  const [editRouteStatus, setEditRouteStatus] = useState<RouteStatus>('draft');
  const [confirmDeleteRoute, setConfirmDeleteRoute] = useState(false);
  const [savingRouteEdit, setSavingRouteEdit] = useState(false);

  // Edit Stop state
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [editStopLabel, setEditStopLabel] = useState('');
  const [editStopMinutes, setEditStopMinutes] = useState('5');
  const [editStopAccess, setEditStopAccess] = useState<AccessDetailTag>('none');
  const [editStopGate, setEditStopGate] = useState('');

  // Bulk Stop Time Editor state
  const [selectedStopIds, setSelectedStopIds] = useState<Record<string, boolean>>({});
  const [bulkMinutes, setBulkMinutes] = useState<string>(String(defaultServiceMinutes || 5));
  const [applyingBulk, setApplyingBulk] = useState(false);

  // Project Contacts derived collections
  const projectContactIdSet = useMemo(
    () => new Set(activeProject?.contactIds || []),
    [activeProject?.contactIds]
  );

  const projectContacts = useMemo(
    () => savedAddresses.filter((a) => projectContactIdSet.has(a.id)),
    [savedAddresses, projectContactIdSet]
  );

  const unassignedProjectContacts = useMemo(
    () => projectContacts.filter((a) => !projectAssignedMap[a.normalizedKey]),
    [projectContacts, projectAssignedMap]
  );

  const assignedProjectContactsCount = projectContacts.length - unassignedProjectContacts.length;

  const filteredProjectContacts = useMemo(() => {
    const q = projContactSearch.trim().toLowerCase();
    return projectContacts.filter((a) => {
      const isAssigned = Boolean(projectAssignedMap[a.normalizedKey]);
      if (projContactFilter === 'unassigned' && isAssigned) return false;
      if (projContactFilter === 'assigned' && !isAssigned) return false;
      if (!q) return true;
      return (
        a.label.toLowerCase().includes(q) ||
        a.formattedAddress.toLowerCase().includes(q) ||
        (a.contactName || '').toLowerCase().includes(q) ||
        (a.customFieldValues?.Dietary || '').toLowerCase().includes(q)
      );
    });
  }, [projectContacts, projectAssignedMap, projContactFilter, projContactSearch]);

  const selectedProjectContacts = useMemo(
    () => filteredProjectContacts.filter((a) => selectedProjContactIds[a.id]),
    [filteredProjectContacts, selectedProjContactIds]
  );

  const selectedUnassignedProjectContacts = useMemo(
    () => selectedProjectContacts.filter((a) => !projectAssignedMap[a.normalizedKey]),
    [selectedProjectContacts, projectAssignedMap]
  );

  // Contacts available to add to this project (filtered by list, search, and Smart Trait Filters!)
  const pickerCandidates = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return savedAddresses.filter((a) => {
      if (projectContactIdSet.has(a.id)) return false;
      if (pickerListId !== 'all' && a.listId !== pickerListId) return false;
      if (!matchesContactTraitFilter(a, pickerFilter)) return false;
      if (!q) return true;
      return (
        a.label.toLowerCase().includes(q) ||
        a.formattedAddress.toLowerCase().includes(q) ||
        (a.contactName || '').toLowerCase().includes(q) ||
        (a.customFieldValues?.Dietary || '').toLowerCase().includes(q)
      );
    });
  }, [savedAddresses, projectContactIdSet, pickerListId, pickerFilter, pickerSearch]);

  const pickerSelectedCount = useMemo(
    () => pickerCandidates.filter((a) => pickerSelectedIds[a.id]).length,
    [pickerCandidates, pickerSelectedIds]
  );

  const selectedCount = useMemo(
    () => stops.filter((s) => selectedStopIds[s.id]).length,
    [stops, selectedStopIds]
  );

  const totalServiceSeconds = useMemo(
    () => stops.reduce((acc, s) => acc + (s.serviceMinutes ?? defaultServiceMinutes ?? 5) * 60, 0),
    [stops, defaultServiceMinutes]
  );

  const remainingSecondsToEnd = useMemo(() => {
    const totalStops = stops.length;
    const driveSec = activeRoute?.durationSeconds ?? 0;
    if (totalStops === 0) return driveSec;
    const remainingStops = stops.filter((s) => !s.checkedIn);
    if (remainingStops.length === 0) return 0;
    const remainingServiceSec = remainingStops.reduce(
      (acc, s) => acc + (s.serviceMinutes ?? defaultServiceMinutes ?? 5) * 60,
      0
    );
    const remainingDriveSec = Math.round(driveSec * (remainingStops.length / totalStops));
    return remainingDriveSec + remainingServiceSec;
  }, [stops, activeRoute?.durationSeconds, defaultServiceMinutes]);

  const estimatedFinishClock = useMemo(
    () => formatFinishClock(remainingSecondsToEnd),
    [remainingSecondsToEnd]
  );

  const stopTimings = useMemo(() => {
    const count = stops.length;
    if (count === 0) return [] as Array<{ arrival: string; travelMins: number }>;
    const legDriveSec = Math.max(
      60,
      Math.round((activeRoute?.durationSeconds || count * 300) / Math.max(1, count))
    );
    let offsetSec = 0;
    return stops.map((s, i) => {
      const travelSec = i === 0 && !startLocation ? 0 : legDriveSec;
      offsetSec += travelSec;
      const arrival = new Date(Date.now() + offsetSec * 1000).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      });
      offsetSec += (s.serviceMinutes ?? defaultServiceMinutes ?? 5) * 60;
      return { arrival, travelMins: Math.max(1, Math.round(travelSec / 60)) };
    });
  }, [stops, activeRoute?.durationSeconds, defaultServiceMinutes, startLocation]);

  const distanceMiles = (activeRoute?.distanceMeters ?? 0) / 1609.344;

  function handleUseCurrentGpsAsStart() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setGpsStartBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onSetStartLocation({
          label: 'My Current Location',
          address: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setShowStartInput(false);
        setGpsStartBusy(false);
      },
      () => {
        setGpsStartBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleCreateRouteSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newRouteTitle.trim()) return;
    setCreatingRoute(true);
    try {
      setPendingExpandAfterCreate(true);
      await onCreateRoute(newRouteTitle.trim(), newRouteMode);
      setNewRouteTitle('');
      setShowNewRouteForm(false);
      setPaneTab('routes');
    } catch (err) {
      setPendingExpandAfterCreate(false);
      throw err;
    } finally {
      setCreatingRoute(false);
    }
  }

  function handleToggleExpandRoute(routeId: string) {
    if (expandedRouteId === routeId) {
      setExpandedRouteId(null);
      setEditingRoute(false);
      setConfirmDeleteRoute(false);
      setCopyingRouteId(null);
      return;
    }
    onSelectRoute(routeId);
    setExpandedRouteId(routeId);
    setEditingRoute(false);
    setConfirmDeleteRoute(false);
    setCopyingRouteId(null);
    setSelectedStopIds({});
  }

  function openCopyRoutePanel(route: RoutePlan) {
    const otherProject = projects.find((p) => p.id !== route.projectId);
    const defaultTarget = otherProject ? otherProject.id : route.projectId;
    setCopyingRouteId(route.id);
    setCopyTargetProjectId(defaultTarget);
    setCopyNewTitle(
      defaultTarget === route.projectId ? `${route.title} (Copy)` : route.title
    );
    setEditingRoute(false);
    setConfirmDeleteRoute(false);
  }

  async function handleCopyRouteSubmit(e: FormEvent, route: RoutePlan) {
    e.preventDefault();
    if (!copyTargetProjectId || !copyNewTitle.trim()) return;
    setCopyBusy(true);
    try {
      await onDuplicateRouteToProject(route, copyTargetProjectId, copyNewTitle.trim());
      setCopyingRouteId(null);
    } finally {
      setCopyBusy(false);
    }
  }

  function startEditRoute() {
    if (!activeRoute) return;
    setEditRouteTitle(activeRoute.title);
    setEditRouteArea(activeRoute.areaLabel || '');
    setEditRouteStatus(activeRoute.status);
    setEditingRoute(true);
    setConfirmDeleteRoute(false);
    setCopyingRouteId(null);
  }

  async function saveRouteEdits(e: FormEvent) {
    e.preventDefault();
    if (!activeRoute || !editRouteTitle.trim()) return;
    setSavingRouteEdit(true);
    try {
      await onUpdateRouteMeta(activeRoute.id, {
        title: editRouteTitle.trim(),
        areaLabel: editRouteArea.trim(),
        status: editRouteStatus,
      });
      setEditingRoute(false);
    } finally {
      setSavingRouteEdit(false);
    }
  }

  function startEditStop(stop: RouteStop) {
    setEditingStopId(stop.id);
    setEditStopLabel(stop.label);
    setEditStopMinutes(String(stop.serviceMinutes ?? defaultServiceMinutes ?? 5));
    setEditStopAccess(stop.accessTag || 'none');
    setEditStopGate(stop.gateCode || '');
  }

  async function saveStopEdit(stop: RouteStop) {
    if (!activeRoute) return;
    await onUpdateStopDetails(activeRoute.id, stop.id, {
      label: editStopLabel.trim() || stop.label,
      serviceMinutes: Math.min(480, Math.max(0, Math.round(Number(editStopMinutes || 5)))),
      accessTag: editStopAccess,
      gateCode: editStopGate.trim(),
    });
    setEditingStopId(null);
  }

  function toggleStopSelection(stopId: string) {
    setSelectedStopIds((prev) => ({ ...prev, [stopId]: !prev[stopId] }));
  }

  function toggleSelectAllStops() {
    const allSelected = stops.length > 0 && stops.every((s) => selectedStopIds[s.id]);
    if (allSelected) {
      setSelectedStopIds({});
    } else {
      const next: Record<string, boolean> = {};
      stops.forEach((s) => {
        next[s.id] = true;
      });
      setSelectedStopIds(next);
    }
  }

  async function handleApplyBulkEdit() {
    const targetIds = stops.filter((s) => selectedStopIds[s.id]).map((s) => s.id);
    if (targetIds.length === 0) return;
    const mins = Math.min(480, Math.max(0, Math.round(Number(bulkMinutes || 0))));
    setApplyingBulk(true);
    try {
      await onBulkUpdateStopTime(targetIds, mins);
      setSelectedStopIds({});
    } finally {
      setApplyingBulk(false);
    }
  }

  const canOptimize = startLocation ? stops.length >= 2 : stops.length >= 3;

  const renderExpandedRouteDetails = (route: RoutePlan) => {
    const isRouteLoaded = activeRoute?.id === route.id;
    const canManageThis = Boolean(
      !isVolunteerMode && (isAdmin || route.ownerUid === currentUid)
    );
    const isCopyingThis = copyingRouteId === route.id;

    if (!isRouteLoaded) {
      return (
        <div className="border-t border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
          Loading route stops...
        </div>
      );
    }

    return (
      <div className="border-t border-slate-200 bg-white">
        {/* Route Quick Actions, Assignment & Travel Mode */}
        <div className="px-4 py-3.5 border-b border-slate-100 space-y-3 bg-slate-50/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {stops.length > 0 && onEnterDriveMode && (
                <button
                  type="button"
                  onClick={onEnterDriveMode}
                  className="min-h-[32px] inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <EditableText textKey="planner_do_route_btn" defaultText="Do Route" />
                </button>
              )}

              {canManageThis && onOpenCustomFieldsModal && (
                <button
                  type="button"
                  onClick={onOpenCustomFieldsModal}
                  className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-900 hover:bg-teal-100 cursor-pointer"
                >
                  <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                  <span>
                    Check-In Fields
                    {(route.customCheckInFields?.length ?? 0) > 0
                      ? ` (${route.customCheckInFields?.length})`
                      : ''}
                  </span>
                </button>
              )}

              {canManageThis && (
                <button
                  type="button"
                  onClick={() =>
                    isCopyingThis ? setCopyingRouteId(null) : openCopyRoutePanel(route)
                  }
                  className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Copy className="h-3 w-3 text-[#0D7A6B]" aria-hidden="true" />
                  <span>Copy to Project</span>
                </button>
              )}

              {canManageThis && (
                <button
                  type="button"
                  onClick={startEditRoute}
                  className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}

              {canManageThis &&
                (confirmDeleteRoute ? (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-2 py-0.5 text-[11px]">
                    <span className="text-red-800 font-medium">Delete?</span>
                    <button
                      type="button"
                      onClick={() => {
                        void onDeleteRoute(route);
                        setConfirmDeleteRoute(false);
                        setExpandedRouteId(null);
                      }}
                      className="rounded bg-red-600 px-1.5 py-0.5 text-white font-semibold cursor-pointer"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRoute(false)}
                      className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-slate-700 cursor-pointer"
                    >
                      No
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteRoute(true)}
                    className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                ))}
            </div>
          </div>

          {/* Copy Route to Same or Different Project Form */}
          {canManageThis && isCopyingThis && (
            <form
              onSubmit={(e) => void handleCopyRouteSubmit(e, route)}
              className="rounded-lg border border-teal-200 bg-teal-50/60 p-3 space-y-2.5"
            >
              <p className="text-[11px] font-semibold text-[#005147]">
                Duplicate Route &amp; Stops to a Project
              </p>
              <div className="space-y-2">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    Target Project
                  </label>
                  <select
                    value={copyTargetProjectId}
                    onChange={(e) => {
                      const nextPid = e.target.value;
                      setCopyTargetProjectId(nextPid);
                      setCopyNewTitle(
                        nextPid === route.projectId ? `${route.title} (Copy)` : route.title
                      );
                    }}
                    className="w-full min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.id === route.projectId ? ' (Current Project)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    New Route Title
                  </label>
                  <input
                    type="text"
                    required
                    value={copyNewTitle}
                    onChange={(e) => setCopyNewTitle(e.target.value)}
                    placeholder="Route title"
                    className="w-full min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={copyBusy || !copyTargetProjectId || !copyNewTitle.trim()}
                  className="min-h-[32px] rounded-full bg-[#0D7A6B] px-3.5 py-1 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
                >
                  {copyBusy ? 'Copying...' : 'Copy Route'}
                </button>
                <button
                  type="button"
                  onClick={() => setCopyingRouteId(null)}
                  className="min-h-[32px] rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {canManageThis && editingRoute && (
            <form
              onSubmit={saveRouteEdits}
              className="rounded-lg border border-slate-200 bg-white p-3 space-y-2"
            >
              <input
                type="text"
                required
                value={editRouteTitle}
                onChange={(e) => setEditRouteTitle(e.target.value)}
                placeholder="Route title"
                className="w-full min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={editRouteArea}
                  onChange={(e) => setEditRouteArea(e.target.value)}
                  placeholder="Zone label"
                  className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                />
                <select
                  value={editRouteStatus}
                  onChange={(e) => setEditRouteStatus(e.target.value as RouteStatus)}
                  className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingRouteEdit}
                  className="min-h-[32px] rounded-full bg-[#0D7A6B] px-3.5 py-1 text-xs font-semibold text-white cursor-pointer"
                >
                  {savingRouteEdit ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingRoute(false)}
                  className="min-h-[32px] rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {canManageThis && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor={`route-volunteer-select-${route.id}`}
                  className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  Assign Volunteer
                </label>
                <select
                  id={`route-volunteer-select-${route.id}`}
                  value={route.assignedVolunteerId || ''}
                  onChange={(e) => {
                    const vol = volunteers.find((v) => v.id === e.target.value);
                    void onUpdateRouteMeta(route.id, {
                      assignedVolunteerId: vol ? vol.id : '',
                      assignedVolunteerName: vol ? vol.name : '',
                      assignedVolunteerEmail: vol ? vol.email : '',
                    });
                  }}
                  className="mt-1 w-full min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                >
                  <option value="">Unassigned</option>
                  {volunteers
                    .filter((v) => v.active)
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor={`route-travel-mode-${route.id}`}
                  className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  Travel Mode
                </label>
                <select
                  id={`route-travel-mode-${route.id}`}
                  value={route.travelMode}
                  onChange={(e) =>
                    void onUpdateRouteMeta(route.id, {
                      travelMode: e.target.value as TravelMode,
                    })
                  }
                  className="mt-1 w-full min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                >
                  <option value="DRIVING">Driving</option>
                  <option value="BICYCLING">Bicycling</option>
                  <option value="WALKING">Walking</option>
                </select>
              </div>
            </div>
          )}

          {/* Clean KPI Strip */}
          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5">
              <p className="text-[10px] font-medium text-emerald-700">
                <EditableText textKey="planner_kpi_stops_complete" defaultText="Stops Complete" />
              </p>
              <p className="font-mono text-xs font-bold text-emerald-900 tabular-nums">
                {route.checkedInCount}/{route.stopsCount}
              </p>
            </div>
            <div className="rounded-lg border border-teal-200 bg-teal-50/60 px-2.5 py-1.5">
              <p className="text-[10px] font-medium text-teal-800">
                <EditableText textKey="planner_kpi_length_end" defaultText="Length to End" />
              </p>
              <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                {formatDuration(remainingSecondsToEnd)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <p className="text-[10px] font-medium text-slate-500">
                <EditableText textKey="planner_kpi_est_finish" defaultText="Est. Finish" />
              </p>
              <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                {estimatedFinishClock}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <p className="text-[10px] font-medium text-slate-500">
                <EditableText textKey="planner_kpi_drive" defaultText="Drive" />
              </p>
              <p className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                {formatDuration(route.durationSeconds)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <p className="text-[10px] font-medium text-slate-500">
                <EditableText textKey="planner_kpi_stop_time" defaultText="Stop Time" />
              </p>
              <p className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                {formatDuration(totalServiceSeconds)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <p className="text-[10px] font-medium text-slate-500">
                <EditableText textKey="planner_kpi_distance" defaultText="Distance" />
              </p>
              <p className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                {distanceMiles.toFixed(1)} mi
              </p>
            </div>
          </div>
        </div>

        {/* Start Location Picker */}
        {canManageThis && (
          <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-[#0D7A6B]" aria-hidden="true" />
                <span>Start Location</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={gpsStartBusy}
                  onClick={handleUseCurrentGpsAsStart}
                  className="min-h-[26px] inline-flex items-center gap-1 rounded-full border border-teal-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#0D7A6B] hover:bg-teal-50 cursor-pointer"
                >
                  <LocateFixed className="h-3 w-3" aria-hidden="true" />
                  <span>{gpsStartBusy ? 'Locating...' : 'Use GPS'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowStartInput((prev) => !prev)}
                  className="min-h-[26px] rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {showStartInput ? 'Hide' : startLocation ? 'Change' : 'Set Address'}
                </button>
              </div>
            </div>

            {startLocation ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-teal-950 truncate">{startLocation.label}</p>
                  <p className="text-[11px] text-teal-800 truncate">{startLocation.address}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onSetStartLocation(null)}
                  aria-label="Clear start location"
                  className="rounded p-1 text-teal-700 hover:bg-teal-100 cursor-pointer shrink-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Using Stop #1 as start. Set a starting base or GPS to optimize all stops from there.
              </p>
            )}

            {showStartInput && (
              <AddressAutocompleteInput
                placeholder="Search starting base or address..."
                onSelect={(payload) => {
                  onSetStartLocation({
                    label: payload.label,
                    address: payload.formattedAddress,
                    lat: payload.lat,
                    lng: payload.lng,
                  });
                  setShowStartInput(false);
                }}
              />
            )}
          </div>
        )}

        {/* Stops Header + Optimize from Start + Auto-Divide */}
        <div className="border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex items-center gap-2">
            <RouteIcon className="h-4 w-4 text-[#0D7A6B]" aria-hidden="true" />
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              <EditableText textKey="planner_stops_heading" defaultText="Stops" /> ({stops.length})
            </h2>
          </div>

          {canManageThis && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={stops.length < 2}
                onClick={onOpenAutoDivide}
                className="min-h-[30px] inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <Split className="h-3 w-3 text-[#0D7A6B]" aria-hidden="true" />
                <EditableText textKey="planner_autodivide_btn" defaultText="Auto-Divide" />
              </button>
              <button
                type="button"
                disabled={!canOptimize}
                onClick={onOptimizeFastestRoute}
                title={
                  startLocation
                    ? 'Optimize all stops starting from your chosen Start Location'
                    : 'Optimize stops starting from Stop #1'
                }
                className="min-h-[30px] inline-flex items-center gap-1 rounded-full bg-[#0D7A6B] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0A6357] disabled:opacity-40 cursor-pointer"
              >
                <Sparkles className="h-3 w-3 text-amber-300" aria-hidden="true" />
                <span>
                  {startLocation ? (
                    <EditableText
                      textKey="planner_optimize_start_btn"
                      defaultText="Optimize from Start"
                    />
                  ) : (
                    <EditableText
                      textKey="planner_optimize_fastest_btn"
                      defaultText="Optimize Fastest"
                    />
                  )}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Add Stop Input */}
        {canManageThis && (
          <div className="border-b border-slate-200 px-4 py-2.5 bg-white">
            <AddressAutocompleteInput
              placeholder="Add stop address (enforces project no-doubles)..."
              onSelect={(payload) => void onAddSingleStopToRoute(payload)}
            />
          </div>
        )}

        {/* Bulk Stop Time Bar */}
        {canManageThis && stops.length > 0 && (
          <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={stops.length > 0 && stops.every((s) => selectedStopIds[s.id])}
                onChange={toggleSelectAllStops}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span className="text-[11px]">
                {selectedCount > 0 ? `${selectedCount} selected` : 'Bulk edit stop time'}
              </span>
            </label>

            {selectedCount > 0 && (
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <input
                  type="number"
                  min="0"
                  max="480"
                  value={bulkMinutes}
                  onChange={(e) => setBulkMinutes(e.target.value)}
                  aria-label="Bulk stop duration in minutes"
                  className="w-14 min-h-[28px] rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-xs tabular-nums"
                />
                <span className="text-[11px] text-slate-500">min</span>
                <button
                  type="button"
                  disabled={applyingBulk}
                  onClick={() => void handleApplyBulkEdit()}
                  className="min-h-[28px] rounded-full bg-[#0D7A6B] px-2.5 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                >
                  {applyingBulk ? '...' : 'Apply'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Stops List */}
        {stops.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-7 text-center text-xs text-slate-500 space-y-1.5">
            <MapPin className="h-5 w-5 text-slate-400" aria-hidden="true" />
            <p className="font-semibold text-slate-700">No stops on this route yet</p>
            <p>Search an address above or add people from the Project Contacts tab.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {stops.map((stop, idx) => {
              const isMoved = stop.checkInOutcome === 'moved' || stop.accessTag === 'moved';
              const isEditingThis = editingStopId === stop.id;
              return (
                <li
                  key={stop.id}
                  className={`px-4 py-3 transition-colors ${
                    isMoved
                      ? 'bg-red-50/40'
                      : stop.checkedIn
                      ? 'bg-emerald-50/30'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {canManageThis && (
                        <input
                          type="checkbox"
                          checked={Boolean(selectedStopIds[stop.id])}
                          onChange={() => toggleStopSelection(stop.id)}
                          aria-label={`Select ${stop.label}`}
                          className="mt-1 h-4 w-4 rounded border-slate-300 shrink-0 cursor-pointer"
                        />
                      )}
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold text-white ${
                          isMoved
                            ? 'bg-red-600'
                            : stop.checkedIn
                            ? 'bg-emerald-600'
                            : 'bg-[#0D7A6B]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        {isEditingThis ? (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={editStopLabel}
                              onChange={(e) => setEditStopLabel(e.target.value)}
                              className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-semibold"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              <input
                                type="number"
                                min="0"
                                max="480"
                                value={editStopMinutes}
                                onChange={(e) => setEditStopMinutes(e.target.value)}
                                className="w-16 rounded border border-slate-300 px-2 py-0.5 font-mono text-[11px]"
                                aria-label="Minutes"
                              />
                              <select
                                value={editStopAccess}
                                onChange={(e) =>
                                  setEditStopAccess(e.target.value as AccessDetailTag)
                                }
                                className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px]"
                              >
                                <option value="none">Standard</option>
                                <option value="locked_gate">Locked Gate</option>
                                <option value="backhouse">Backhouse</option>
                                <option value="buzzer">Buzzer</option>
                                <option value="moved">Moved</option>
                              </select>
                              <input
                                type="text"
                                value={editStopGate}
                                onChange={(e) => setEditStopGate(e.target.value)}
                                placeholder="Code #"
                                className="w-20 rounded border border-slate-300 px-2 py-0.5 font-mono text-[11px]"
                              />
                            </div>
                            <div className="flex gap-1.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => void saveStopEdit(stop)}
                                className="rounded-full bg-[#0D7A6B] px-3 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStopId(null)}
                                className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] text-slate-700 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {stop.label}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">{stop.address}</p>

                            {!isVolunteerMode && (
                              <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                                {stopTimings[idx]?.arrival ? `${stopTimings[idx].arrival} · ` : ''}
                                {stop.serviceMinutes ?? defaultServiceMinutes ?? 5} min
                                {idx > 0 && stopTimings[idx]
                                  ? ` · ${stopTimings[idx].travelMins}m drive`
                                  : ''}
                                {stop.personStatus ? ` · ${stop.personStatus}` : ''}
                                {stop.checkInOutcome && !stop.personStatus
                                  ? ` · ${CHECK_IN_OUTCOME_LABELS[stop.checkInOutcome]}`
                                  : ''}
                              </p>
                            )}

                            {((stop.accessTag && stop.accessTag !== 'none') || stop.gateCode) && (
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {stop.gateCode && (
                                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 border border-amber-300 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-950">
                                    <KeyRound className="h-2.5 w-2.5 text-amber-700" aria-hidden="true" />
                                    #{stop.gateCode}
                                  </span>
                                )}
                                {stop.accessTag && stop.accessTag !== 'none' && (
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      stop.accessTag === 'moved'
                                        ? 'bg-red-100 text-red-800'
                                        : 'bg-amber-50 text-amber-900'
                                    }`}
                                  >
                                    {ACCESS_TAG_LABELS[stop.accessTag]}
                                  </span>
                                )}
                              </div>
                            )}

                            {!isVolunteerMode &&
                              stop.customFieldValues &&
                              Object.keys(stop.customFieldValues).length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {Object.entries(stop.customFieldValues).map(([k, v]) => (
                                    <span
                                      key={k}
                                      className={`rounded border px-1.5 py-0.5 text-[10px] ${
                                        k === 'Gave Donation' && v.startsWith('Yes')
                                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900 font-medium'
                                          : 'border-slate-200 bg-slate-50 text-slate-700'
                                      }`}
                                    >
                                      <strong className="font-medium text-slate-900">{k}:</strong> {v}
                                    </span>
                                  ))}
                                </div>
                              )}
                          </>
                        )}
                      </div>
                    </div>

                    {!isEditingThis && (
                      <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setNavRequest({ stop, nonce: Date.now() });
                            const mapEl = document.getElementById('route-map-panel');
                            if (mapEl && window.innerWidth < 1024) {
                              mapEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }
                          }}
                          title={`Directions to ${stop.label}`}
                          aria-label={`Directions to ${stop.label}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-teal-200 bg-teal-50 text-[#0D7A6B] hover:bg-teal-100 cursor-pointer"
                        >
                          <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        {!stop.checkedIn && onQuickMarkDone && (
                          <button
                            type="button"
                            disabled={quickDoneStopId === stop.id}
                            onClick={async () => {
                              setQuickDoneStopId(stop.id);
                              try {
                                await onQuickMarkDone(stop);
                              } finally {
                                setQuickDoneStopId(null);
                              }
                            }}
                            title="1-tap Mark Done"
                            aria-label={`Quick mark ${stop.label} done`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenCheckIn(stop)}
                          className={`min-h-[28px] inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${
                            stop.checkedIn
                              ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-[#0D7A6B] text-white hover:bg-[#0A6357]'
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>{stop.checkedIn ? 'Update' : 'Check In'}</span>
                        </button>

                        {canManageThis && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void onMoveStop(idx, -1)}
                              aria-label={`Move ${stop.label} up`}
                              className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === stops.length - 1}
                              onClick={() => void onMoveStop(idx, 1)}
                              aria-label={`Move ${stop.label} down`}
                              className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditStop(stop)}
                              aria-label={`Edit ${stop.label}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onRemoveStop(stop)}
                              aria-label={`Remove ${stop.label}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col lg:flex-row min-h-[calc(100vh-56px)] lg:h-screen bg-white">
      {/* Left White Panel: Opened Project Workspace (Routes + Project Contacts) */}
      <section className="w-full lg:w-[480px] xl:w-[520px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col lg:overflow-y-auto">
        {/* Top Project Header */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-200 space-y-3">
          {onBackToProjects && !isVolunteerMode && (
            <button
              type="button"
              onClick={onBackToProjects}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D7A6B] hover:text-[#005147] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <EditableText textKey="planner_all_projects_btn" defaultText="All Projects" />
            </button>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {activeProject && (
                <ProjectTypeLogo
                  typeId={activeProject.projectTypeId}
                  typeName={activeProject.projectTypeName}
                  size="sm"
                />
              )}
              <div className="min-w-0">
                <h1 className="font-display text-xl font-bold text-slate-900 truncate">
                  {activeProject ? (
                    activeProject.name
                  ) : (
                    <EditableText textKey="planner_page_title" defaultText="Project" />
                  )}
                </h1>
              </div>
            </div>

            {!isVolunteerMode && activeProject && (
              paneTab === 'routes' ? (
                <button
                  type="button"
                  onClick={() => setShowNewRouteForm((prev) => !prev)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {showNewRouteForm ? (
                      'Close'
                    ) : (
                      <EditableText textKey="planner_new_route_btn" defaultText="New Route" />
                    )}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPickerListId('all');
                    setPickerSearch('');
                    setPickerFilter(EMPTY_TRAIT_FILTER);
                    setPickerSelectedIds({});
                    setShowAddContactsModal(true);
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <EditableText textKey="planner_add_contacts_btn" defaultText="Add Contacts" />
                </button>
              )
            )}
          </div>

          {/* Project Context & Quick Project Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-500 font-mono tabular-nums">
              {routes.length} {routes.length === 1 ? 'route' : 'routes'} · {projectContacts.length}{' '}
              {projectContacts.length === 1 ? 'contact' : 'contacts'}
            </span>

            {!isVolunteerMode && activeProject && (
              <div className="flex items-center gap-2.5">
                {onDuplicateProject && (
                  <button
                    type="button"
                    disabled={duplicatingProject}
                    onClick={async () => {
                      setDuplicatingProject(true);
                      try {
                        await onDuplicateProject(activeProject);
                      } finally {
                        setDuplicatingProject(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 font-medium text-[#0D7A6B] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {duplicatingProject ? (
                        'Duplicating...'
                      ) : (
                        <EditableText
                          textKey="planner_duplicate_proj_btn"
                          defaultText="Duplicate Project"
                        />
                      )}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenProjectModal('edit_type')}
                  className="text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <EditableText textKey="planner_edit_proj_btn" defaultText="Edit Project" />
                </button>
              </div>
            )}
          </div>

          {/* Sub-Tab Switcher: Routes vs Project Contacts */}
          {!isVolunteerMode && activeProject && (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setPaneTab('routes')}
                className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  paneTab === 'routes'
                    ? 'bg-white text-[#005147] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <RouteIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  <EditableText textKey="planner_tab_routes" defaultText="Routes" /> ({routes.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPaneTab('contacts')}
                className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  paneTab === 'contacts'
                    ? 'bg-white text-[#005147] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  <EditableText
                    textKey="planner_tab_contacts"
                    defaultText="Project Contacts"
                  />{' '}
                  ({projectContacts.length})
                </span>
              </button>
            </div>
          )}

          {/* Create New Route Inline Form (also enables Area Selector on Map) */}
          {paneTab === 'routes' && showNewRouteForm && !isVolunteerMode && (
            <form
              onSubmit={handleCreateRouteSubmit}
              className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5 space-y-2.5"
            >
              <p className="text-[11px] font-semibold text-teal-900">
                New Route · Area Selector enabled on map (Draw Polygon or Radius Zone)
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  required
                  autoFocus
                  value={newRouteTitle}
                  onChange={(e) => setNewRouteTitle(e.target.value)}
                  placeholder="Route name (e.g. Friday Eastern Pkwy)"
                  aria-label="New route name"
                  className="flex-1 min-w-[180px] min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs text-slate-900"
                />
                <select
                  value={newRouteMode}
                  onChange={(e) => setNewRouteMode(e.target.value as TravelMode)}
                  aria-label="New route travel mode"
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                >
                  <option value="DRIVING">Driving</option>
                  <option value="BICYCLING">Bicycling</option>
                  <option value="WALKING">Walking</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-teal-800">
                  Or outline a zone on the map to auto-create.
                </span>
                <button
                  type="submit"
                  disabled={creatingRoute || !newRouteTitle.trim()}
                  className="min-h-[34px] rounded-full bg-[#0D7A6B] px-4 py-1 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
                >
                  {creatingRoute ? 'Creating...' : 'Create Route'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* ============================================================
            TAB 1: ROUTES ACCORDION LIST
            ============================================================ */}
        {paneTab === 'routes' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F7F9FC]">
            {routes.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-[#0D7A6B]">
                  <RouteIcon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">
                    <EditableText
                      textKey="planner_empty_routes_title"
                      defaultText="No routes in this project yet"
                    />
                  </p>
                  <p className="text-xs text-slate-500">
                    <EditableText
                      textKey="planner_empty_routes_sub"
                      defaultText="Create a route or add contacts in Project Contacts and Auto-Divide them into routes."
                    />
                  </p>
                </div>
                {!isVolunteerMode && activeProject && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewRouteForm(true)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>New Route</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaneTab('contacts')}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Users className="h-3.5 w-3.5 text-[#0D7A6B]" aria-hidden="true" />
                      <span>Project Contacts</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              routes.map((r) => {
                const isExpanded = expandedRouteId === r.id;
                const rMiles = ((r.distanceMeters ?? 0) / 1609.344).toFixed(1);

                return (
                  <div
                    key={r.id}
                    className={`rounded-xl border bg-white overflow-hidden transition-all ${
                      isExpanded
                        ? 'border-[#0D7A6B] shadow-sm ring-1 ring-[#0D7A6B]/15'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleExpandRoute(r.id)}
                      aria-expanded={isExpanded}
                      className={`w-full px-4 py-3.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        isExpanded ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              r.status === 'completed'
                                ? 'bg-[#7CB342] text-white'
                                : r.status === 'active'
                                ? 'bg-[#0D7A6B] text-white'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {r.status === 'completed' ? 'Finished' : r.status}
                          </span>
                          {r.areaLabel && (
                            <span className="text-[10px] font-medium text-slate-500 truncate">
                              · {r.areaLabel}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-bold text-slate-900 truncate">
                          {r.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums truncate">
                          {r.checkedInCount}/{r.stopsCount} stops · {rMiles} mi ·{' '}
                          {r.assignedVolunteerName || 'Unassigned'}
                        </p>
                      </div>

                      <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                          isExpanded
                            ? 'bg-[#0D7A6B] text-white'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                    </button>

                    {isExpanded && renderExpandedRouteDetails(r)}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ============================================================
            TAB 2: PROJECT CONTACTS POOL (ADD TO ROUTE OR AUTO-DIVIDE)
            ============================================================ */}
        {paneTab === 'contacts' && activeProject && (
          <div className="flex-1 overflow-y-auto flex flex-col bg-[#F7F9FC]">
            {/* Filter, Search & Quick Divide Header */}
            <div className="border-b border-slate-200 bg-white px-4 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-[11px]">
                  {(
                    [
                      { id: 'all' as const, label: `All (${projectContacts.length})` },
                      { id: 'unassigned' as const, label: `Unassigned (${unassignedProjectContacts.length})` },
                      { id: 'assigned' as const, label: `In Route (${assignedProjectContactsCount})` },
                    ]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setProjContactFilter(f.id);
                        setSelectedProjContactIds({});
                      }}
                      className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                        projContactFilter === f.id
                          ? 'bg-[#005147] text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {unassignedProjectContacts.length >= 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      onAutoDivideAreaContacts(unassignedProjectContacts, activeProject.name)
                    }
                    className="min-h-[28px] inline-flex items-center gap-1 rounded-full border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-[#005147] hover:bg-teal-100 cursor-pointer"
                  >
                    <Split className="h-3 w-3" aria-hidden="true" />
                    <span>Auto-Divide All ({unassignedProjectContacts.length})</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={
                    filteredProjectContacts.length > 0 &&
                    filteredProjectContacts.every((c) => selectedProjContactIds[c.id])
                  }
                  onChange={() => {
                    const allChecked =
                      filteredProjectContacts.length > 0 &&
                      filteredProjectContacts.every((c) => selectedProjContactIds[c.id]);
                    if (allChecked) {
                      setSelectedProjContactIds({});
                    } else {
                      const next: Record<string, boolean> = {};
                      filteredProjectContacts.forEach((c) => {
                        next[c.id] = true;
                      });
                      setSelectedProjContactIds(next);
                    }
                  }}
                  aria-label="Select all project contacts"
                  className="h-4 w-4 rounded border-slate-300 shrink-0 cursor-pointer"
                />
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={projContactSearch}
                    onChange={(e) => setProjContactSearch(e.target.value)}
                    placeholder="Search project contacts..."
                    className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1 text-xs text-slate-900"
                  />
                </div>
              </div>

              {/* Action Bar for Selected Project Contacts */}
              {selectedProjectContacts.length > 0 && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#005147]">
                      {selectedProjectContacts.length} selected (
                      {selectedUnassignedProjectContacts.length} unassigned)
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await onRemoveContactsFromProject(
                          activeProject.id,
                          selectedProjectContacts.map((c) => c.id)
                        );
                        setSelectedProjContactIds({});
                      }}
                      className="inline-flex items-center gap-1 font-medium text-red-700 hover:underline cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>Remove from Project</span>
                    </button>
                  </div>

                  {selectedUnassignedProjectContacts.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label="Choose route in this project"
                          value={assignTargetRouteId}
                          onChange={(e) => setAssignTargetRouteId(e.target.value)}
                          className="flex-1 min-w-[140px] min-h-[32px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                        >
                          <option value="__new__">+ New Route in Project</option>
                          {routes.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title} ({r.stopsCount} stops)
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={assigningContactsBusy}
                          onClick={async () => {
                            setAssigningContactsBusy(true);
                            try {
                              await onAddProjectContactsToRoute(
                                selectedUnassignedProjectContacts,
                                assignTargetRouteId,
                                assignTargetRouteId === '__new__'
                                  ? assignNewRouteTitle.trim() ||
                                      `${activeProject.name} · Route ${routes.length + 1}`
                                  : undefined
                              );
                              setSelectedProjContactIds({});
                              setAssignNewRouteTitle('');
                              setPaneTab('routes');
                            } finally {
                              setAssigningContactsBusy(false);
                            }
                          }}
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-full bg-[#0D7A6B] px-3.5 py-1 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                          <span>{assigningContactsBusy ? 'Adding...' : 'Add to Route'}</span>
                        </button>

                        {selectedUnassignedProjectContacts.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              onAutoDivideAreaContacts(
                                selectedUnassignedProjectContacts,
                                activeProject.name
                              );
                              setSelectedProjContactIds({});
                            }}
                            className="min-h-[32px] inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Split className="h-3 w-3 text-[#0D7A6B]" aria-hidden="true" />
                            <span>Divide</span>
                          </button>
                        )}
                      </div>

                      {assignTargetRouteId === '__new__' && (
                        <input
                          type="text"
                          value={assignNewRouteTitle}
                          onChange={(e) => setAssignNewRouteTitle(e.target.value)}
                          placeholder={`New route title (default: ${activeProject.name} · Route ${routes.length + 1})`}
                          className="w-full min-h-[32px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Project Contacts List Body */}
            <div className="flex-1 overflow-y-auto p-3.5">
              {projectContacts.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-[#0D7A6B]">
                    <UserPlus className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-900">
                      <EditableText
                        textKey="planner_empty_contacts_title"
                        defaultText="No contacts in this project yet"
                      />
                    </p>
                    <p className="text-xs text-slate-500">
                      <EditableText
                        textKey="planner_empty_contacts_sub"
                        defaultText="Add contacts from your directory (with filters like Exclude Gluten-Free or Exclude Has Tefillin), then add or divide them into routes."
                        multiline
                      />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPickerListId('all');
                      setPickerSearch('');
                      setPickerFilter(EMPTY_TRAIT_FILTER);
                      setPickerSelectedIds({});
                      setShowAddContactsModal(true);
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-5 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Contacts to Project</span>
                  </button>
                </div>
              ) : filteredProjectContacts.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                  No project contacts match this filter.
                </div>
              ) : (
                <ul className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
                  {filteredProjectContacts.map((contact) => {
                    const assignedInfo = projectAssignedMap[contact.normalizedKey];
                    const isChecked = Boolean(selectedProjContactIds[contact.id]);
                    const hasMez = hasMitzvahTrait(contact, 'Mezuzah');
                    const hasTef = hasMitzvahTrait(contact, 'Tefillin');
                    const dietary = getDietaryTraits(contact);
                    return (
                      <li
                        key={contact.id}
                        className={`flex items-start justify-between gap-2 px-3.5 py-2.5 text-xs transition-colors ${
                          isChecked ? 'bg-teal-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              setSelectedProjContactIds((prev) => ({
                                ...prev,
                                [contact.id]: !prev[contact.id],
                              }))
                            }
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 shrink-0 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {contact.contactName?.trim() || contact.label}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {contact.formattedAddress}
                            </p>
                            {(hasMez || hasTef || dietary.length > 0) && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {hasMez && (
                                  <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                    Mezuzah
                                  </span>
                                )}
                                {hasTef && (
                                  <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900">
                                    Tefillin
                                  </span>
                                )}
                                {dietary.map((d) => (
                                  <span
                                    key={d}
                                    className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900"
                                  >
                                    {d}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </label>

                        <div className="shrink-0 text-right">
                          {assignedInfo ? (
                            <span className="inline-block max-w-[120px] truncate rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              {assignedInfo.routeTitle}
                            </span>
                          ) : (
                            <span className="inline-block rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                              Unassigned
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Right Full-Bleed Map Pane */}
      <section id="route-map-panel" className="flex-1 min-w-0 flex flex-col lg:overflow-y-auto">
        <RouteMapWorkspace
          stops={stops}
          travelMode={activeRoute?.travelMode || defaultTravelMode}
          isVolunteerMode={isVolunteerMode}
          showAreaSelector={showNewRouteForm && !isVolunteerMode}
          fullHeight
          startLocation={startLocation}
          optimizeRequestNonce={optimizeRequestNonce}
          savedAddresses={
            isVolunteerMode
              ? []
              : projectContacts.length > 0
              ? projectContacts
              : savedAddresses
          }
          projectAssignedMap={projectAssignedMap}
          navigateToStopRequest={navRequest}
          onRouteComputed={onRouteComputed}
          onAddAreaContactsToRoute={onAddAreaContactsToRoute}
          onCreateNewRouteFromArea={onCreateNewRouteFromArea}
          onAutoDivideArea={onAutoDivideAreaContacts}
          onQuickCheckInStop={onOpenCheckIn}
        />
      </section>

      {/* ============================================================
          ADD CONTACTS TO PROJECT MODAL (WITH SMART TRAIT FILTERS)
          ============================================================ */}
      {showAddContactsModal && activeProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-[2px] overflow-y-auto">
          <div className="my-6 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-[#005147] px-5 py-4 text-white">
              <div>
                <h2 className="font-display text-lg font-bold">
                  Add Contacts to {activeProject.name}
                </h2>
                <p className="mt-0.5 text-xs text-teal-100/85">
                  Filter by Mezuzah, Tefillin, or Dietary options (e.g. exclude Gluten-Free or exclude Has Tefillin) before adding lists or individuals.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddContactsModal(false)}
                aria-label="Close add contacts modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-teal-200 hover:bg-[#0A6A5E] hover:text-white cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Smart Include / Exclude Filters Box */}
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#005147]">
                    <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Smart Filters</span>
                  </span>
                  {hasActiveTraitFilters(pickerFilter) && (
                    <button
                      type="button"
                      onClick={() => setPickerFilter(EMPTY_TRAIT_FILTER)}
                      className="text-[11px] font-semibold text-[#0D7A6B] hover:underline cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
                      Mezuzah Filter
                    </label>
                    <select
                      value={pickerFilter.mezuzah}
                      onChange={(e) =>
                        setPickerFilter((prev) => ({
                          ...prev,
                          mezuzah: e.target.value as TriFilterMode,
                        }))
                      }
                      className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                    >
                      <option value="any">Any (Include Everyone)</option>
                      <option value="exclude">Exclude Has Mezuzah (Needs Mezuzah)</option>
                      <option value="only">Only Has Mezuzah</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
                      Tefillin Filter
                    </label>
                    <select
                      value={pickerFilter.tefillin}
                      onChange={(e) =>
                        setPickerFilter((prev) => ({
                          ...prev,
                          tefillin: e.target.value as TriFilterMode,
                        }))
                      }
                      className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                    >
                      <option value="any">Any (Include Everyone)</option>
                      <option value="exclude">Exclude Has Tefillin (Needs Tefillin)</option>
                      <option value="only">Only Has Tefillin</option>
                    </select>
                  </div>
                </div>

                {/* Dietary Include/Exclude Click-to-Cycle Buttons */}
                <div className="space-y-1.5">
                  <p className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    <Utensils className="h-3 w-3" aria-hidden="true" />
                    <span>Dietary Filters (click to cycle: Exclude → Only → Any)</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {DIETARY_OPTIONS.map((opt: DietaryOption) => {
                      const mode = pickerFilter.dietary[opt] || 'any';
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setPickerFilter((prev) => ({
                              ...prev,
                              dietary: {
                                ...prev.dietary,
                                [opt]: cycleDietaryMode(prev.dietary[opt]),
                              },
                            }))
                          }
                          className={`min-h-[28px] rounded-md border px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                            mode === 'exclude'
                              ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                              : mode === 'only'
                              ? 'border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-200'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {mode === 'exclude'
                            ? `Exclude ${opt}`
                            : mode === 'only'
                            ? `Only ${opt}`
                            : opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 1-Click Add Whole Contact Lists (Respecting Smart Filters!) */}
              {contactLists.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Quick Add Contact List (Filtered)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {contactLists.map((lst) => {
                      const matchingInList = savedAddresses.filter(
                        (a) =>
                          a.listId === lst.id &&
                          !projectContactIdSet.has(a.id) &&
                          matchesContactTraitFilter(a, pickerFilter)
                      );
                      return (
                        <button
                          key={lst.id}
                          type="button"
                          disabled={pickerBusy || matchingInList.length === 0}
                          onClick={async () => {
                            setPickerBusy(true);
                            try {
                              await onAddContactsToProject(
                                activeProject.id,
                                matchingInList.map((a) => a.id)
                              );
                            } finally {
                              setPickerBusy(false);
                            }
                          }}
                          className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:border-[#0D7A6B] hover:bg-teal-50/50 disabled:opacity-40 cursor-pointer"
                        >
                          <FolderPlus className="h-3.5 w-3.5 text-[#0D7A6B]" aria-hidden="true" />
                          <span>{lst.name}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            +{matchingInList.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Search & Filter Individual Matching Contacts */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by contact list"
                    value={pickerListId}
                    onChange={(e) => {
                      setPickerListId(e.target.value);
                      setPickerSelectedIds({});
                    }}
                    className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                  >
                    <option value="all">All Contact Lists</option>
                    {contactLists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <div className="relative flex-1 min-w-[160px]">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Search matching contacts..."
                      className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1 text-xs"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="flex items-center justify-between gap-2 bg-slate-50 border-b border-slate-200 px-3 py-2 text-[11px]">
                    <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={
                          pickerCandidates.length > 0 &&
                          pickerCandidates.every((c) => pickerSelectedIds[c.id])
                        }
                        onChange={() => {
                          const allChecked =
                            pickerCandidates.length > 0 &&
                            pickerCandidates.every((c) => pickerSelectedIds[c.id]);
                          if (allChecked) {
                            setPickerSelectedIds({});
                          } else {
                            const next: Record<string, boolean> = {};
                            pickerCandidates.forEach((c) => {
                              next[c.id] = true;
                            });
                            setPickerSelectedIds(next);
                          }
                        }}
                        className="h-4 w-4 rounded border-slate-300 cursor-pointer"
                      />
                      <span>{pickerCandidates.length} matching contacts available</span>
                    </label>
                    {pickerCandidates.length > 0 && (
                      <button
                        type="button"
                        disabled={pickerBusy}
                        onClick={async () => {
                          setPickerBusy(true);
                          try {
                            await onAddContactsToProject(
                              activeProject.id,
                              pickerCandidates.map((c) => c.id)
                            );
                            setShowAddContactsModal(false);
                          } finally {
                            setPickerBusy(false);
                          }
                        }}
                        className="font-semibold text-[#0D7A6B] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        Add All Matching ({pickerCandidates.length})
                      </button>
                    )}
                  </div>

                  {pickerCandidates.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No additional contacts match your current filters.
                    </div>
                  ) : (
                    <ul className="max-h-[240px] overflow-y-auto divide-y divide-slate-100">
                      {pickerCandidates.slice(0, 200).map((c) => {
                        const checked = Boolean(pickerSelectedIds[c.id]);
                        const hasMez = hasMitzvahTrait(c, 'Mezuzah');
                        const hasTef = hasMitzvahTrait(c, 'Tefillin');
                        const dietary = getDietaryTraits(c);
                        return (
                          <li key={c.id} className="px-3 py-2 hover:bg-slate-50">
                            <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setPickerSelectedIds((prev) => ({
                                    ...prev,
                                    [c.id]: !prev[c.id],
                                  }))
                                }
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-slate-900 truncate">
                                  {c.contactName?.trim() || c.label}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {c.formattedAddress}
                                </p>
                                {(hasMez || hasTef || dietary.length > 0) && (
                                  <div className="mt-0.5 flex flex-wrap gap-1">
                                    {hasMez && (
                                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                        Mezuzah
                                      </span>
                                    )}
                                    {hasTef && (
                                      <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900">
                                        Tefillin
                                      </span>
                                    )}
                                    {dietary.map((d) => (
                                      <span
                                        key={d}
                                        className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900"
                                      >
                                        {d}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </label>
                          </li>
                        );
                      })}
                      {pickerCandidates.length > 200 && (
                        <li className="px-3 py-2 text-center text-[11px] text-slate-500 bg-slate-50">
                          Showing first 200 of {pickerCandidates.length} — use{' '}
                          <strong>Add All Matching ({pickerCandidates.length})</strong> above to add all at once.
                        </li>
                      )}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
              <span className="text-xs text-slate-600">
                {pickerSelectedCount} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddContactsModal(false)}
                  className="min-h-[36px] rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={pickerBusy || pickerSelectedCount === 0}
                  onClick={async () => {
                    const ids = pickerCandidates
                      .filter((c) => pickerSelectedIds[c.id])
                      .map((c) => c.id);
                    if (ids.length === 0) return;
                    setPickerBusy(true);
                    try {
                      await onAddContactsToProject(activeProject.id, ids);
                      setShowAddContactsModal(false);
                    } finally {
                      setPickerBusy(false);
                    }
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-5 py-1.5 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {pickerBusy ? 'Adding...' : `Add Selected (${pickerSelectedCount})`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
