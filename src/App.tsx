/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, sendEmailVerification, signOut, User } from 'firebase/auth';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CreditCard,
  Eye,
  FolderKanban,
  History,
  KeyRound,
  LogOut,
  MailCheck,
  MapPin,
  Megaphone,
  Menu,
  Navigation,
  Pencil,
  Play,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Split,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { auth } from './lib/firebase';
import {
  AccessDetailTag,
  ActivityEntityType,
  ActivityLog,
  BillingCharge,
  CheckInOutcome,
  CheckInReport,
  ContactList,
  getPlanLimits,
  getResolvedPricingTiers,
  ItemDiscountConfig,
  PlanOverrideConfig,
  PlanTier,
  Project,
  ProjectAssignedAddress,
  ProjectFieldDefinition,
  ProjectTypePreset,
  PromoCode,
  PromoDiscountType,
  PromoScope,
  RoutePlan,
  RouteStatus,
  RouteStop,
  SavedAddress,
  TravelMode,
  UserProfile,
  UserRole,
  UserSession,
  VehicleType,
  Volunteer,
  WorkspaceSettings,
} from './types/app';
import {
  addSavedAddressesBatch,
  addStopsToRouteWithDedupe,
  adminDeleteUserAccount,
  adminUpdateUserAccount,
  autoDivideAddressesIntoNewRoutes,
  autoDivideRouteStops,
  bulkUpdateStopsServiceTime,
  checkInAtStop,
  claimActiveUserSession,
  clearActiveUserSession,
  createContactList,
  createCustomProjectType,
  createProject,
  createPromoCode,
  createRoute,
  createVolunteer,
  DEFAULT_WORKSPACE_SETTINGS,
  deleteActivityLog,
  deleteBillingCharge,
  deleteCheckInReportAdmin,
  deleteContactListWithAddresses,
  deleteCustomProjectType,
  deleteProjectWithRoutes,
  deletePromoCode,
  deleteRouteWithStops,
  deleteSavedAddress,
  deleteSavedAddressesBatch,
  deleteVolunteer,
  duplicateProjectWithRoutes,
  duplicateRouteToProject,
  ensureUserProfile,
  incrementPromoRedemption,
  loadActivityLogs,
  loadAllBillingChargesAdmin,
  loadAllCheckInReportsAdmin,
  loadAllProjectsAdmin,
  loadAllRoutesAdmin,
  loadAllUserProfiles,
  loadAllUserSessions,
  loadAllVolunteersAdmin,
  loadAssignedRoutesForVolunteer,
  loadCheckInReports,
  loadContactLists,
  loadCustomProjectTypes,
  loadProjectAssignedAddresses,
  loadProjects,
  loadPromoCodes,
  loadRoutes,
  loadRouteStops,
  loadSavedAddresses,
  loadVolunteers,
  loadWorkspaceSettings,
  lookupPromoCode,
  recordActivityLog,
  removeStopFromRouteWithDedupe,
  reorderRouteStops,
  saveWorkspaceSettings,
  subscribeToActiveSession,
  togglePromoCodeActive,
  toggleVolunteerActive,
  updateAddressAccessDetails,
  updateCheckInReportAdmin,
  updateContactList,
  updateProjectContacts,
  updateProjectTypeConfig,
  updateRouteMetadata,
  updateRouteStopDetails,
  updateUserAccountCheckInFields,
  updateUserPricingDefaults,
  updateVolunteerDetails,
  validatePromoForUser,
} from './lib/firestoreStore';
import {
  DietaryOption,
  withToggledDietaryTrait,
  withToggledMitzvahTrait,
} from './lib/contactTraits';
import { BUILTIN_PROJECT_TYPES } from './lib/projectTypes';
import { normalizeAddressKey } from './lib/dedupe';
import { optimizeStopsFromStart, twoOptOptimizeIntermediates } from './lib/mapsHelpers';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MivtzahBrandMark } from './components/MivtzahLogo';
import { AuthPanel, PortalChoice } from './components/AuthPanel';
import {
  AdminEditProvider,
  AdminPageFieldsDrawer,
  EditablePrice,
  EditableText,
} from './components/AdminEditable';
import { SelectedAddressPayload } from './components/AddressAutocompleteInput';
import { AddressImportModal } from './components/AddressImportModal';
import { CheckInModal, CheckInSubmission } from './components/CheckInModal';
import { CustomFieldsModal } from './components/CustomFieldsModal';
import { ProjectModal } from './components/ProjectModal';
import { RoutesPlannerView } from './components/RoutesPlannerView';
import { RouteComputedResult, StartLocationPoint } from './components/RouteMapWorkspace';
import { DriveModeView } from './components/DriveModeView';
import { ContactsDirectoryView } from './components/ContactsDirectoryView';
import { VolunteersReportsView } from './components/VolunteersReportsView';
import { HistoryPageView } from './components/HistoryPageView';
import { PricingBillingView, PricingDefaultsUpdatePayload } from './components/PricingBillingView';
import { AdminSettingsView } from './components/AdminSettingsView';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { AutoDivideModal } from './components/AutoDivideModal';
import { PermissionsPromptModal } from './components/PermissionsPromptModal';
import { ProjectsView } from './components/ProjectsView';
import {
  ASHLAND_SAMPLE_LIST_NAME,
  generateAshlandSampleAddresses,
} from './lib/ashlandSampleData';

type NavTab =
  | 'projects'
  | 'routes'
  | 'drive'
  | 'contacts'
  | 'reports'
  | 'history'
  | 'settings_account'
  | 'settings_plans'
  | 'admin';

const BOOTSTRAP_ADMIN_EMAIL = 'sholomberzwiebelphone@gmail.com';

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const seen: Record<string, boolean> = {};
  const merged: T[] = [];
  [...primary, ...secondary].forEach((item) => {
    if (!seen[item.id]) {
      seen[item.id] = true;
      merged.push(item);
    }
  });
  return merged;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workspaceSettings, setWorkspaceSettings] = useState<WorkspaceSettings>(
    DEFAULT_WORKSPACE_SETTINGS
  );

  // Admin Edit Mode, Announcements, Role Preview, Account Impersonation, Single Active Session
  const [editMode, setEditMode] = useState(false);
  const [adminLandingPreview, setAdminLandingPreview] = useState(false);
  const [fieldsDrawerOpen, setFieldsDrawerOpen] = useState(false);
  const [adminViewAs, setAdminViewAs] = useState<UserRole>('admin');
  const [impersonatedUser, setImpersonatedUser] = useState<UserProfile | null>(null);
  const [dismissedAnnouncement, setDismissedAnnouncement] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [sessionClaimedUid, setSessionClaimedUid] = useState<string | null>(null);
  const tabSessionIdRef = useRef<string>('');
  const signingOutManuallyRef = useRef(false);

  // Navigation & Modals
  const [activeTab, setActiveTab] = useState<NavTab>('projects');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quotaBannerVisible, setQuotaBannerVisible] = useState(false);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [importModalListId, setImportModalListId] = useState<string | null>(null);
  const [checkInTargetStop, setCheckInTargetStop] = useState<RouteStop | null>(null);
  const [customFieldsModalOpen, setCustomFieldsModalOpen] = useState(false);
  const [projectModalMode, setProjectModalMode] = useState<'create' | 'edit_type' | null>(null);
  const [autoDivideTarget, setAutoDivideTarget] = useState<
    | { mode: 'route'; route: RoutePlan; stops: RouteStop[] }
    | { mode: 'contacts'; addresses: SavedAddress[]; prefix: string }
    | null
  >(null);

  // Start Location for Optimize from Start
  const [startLocation, setStartLocation] = useState<StartLocationPoint | null>(null);

  // Domain Data
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [customProjectTypes, setCustomProjectTypes] = useState<ProjectTypePreset[]>([]);
  const [projectAssignedMap, setProjectAssignedMap] = useState<
    Record<string, ProjectAssignedAddress>
  >({});
  const [contactLists, setContactLists] = useState<ContactList[]>([]);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [routes, setRoutes] = useState<RoutePlan[]>([]);
  const [activeRouteId, setActiveRouteId] = useState<string>('');
  const [stops, setStops] = useState<RouteStop[]>([]);
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [reports, setReports] = useState<CheckInReport[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  // Admin All-Account Data
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [activeSessions, setActiveSessions] = useState<UserSession[]>([]);
  const [adminAllProjects, setAdminAllProjects] = useState<Project[]>([]);
  const [adminAllRoutes, setAdminAllRoutes] = useState<RoutePlan[]>([]);
  const [adminAllVolunteers, setAdminAllVolunteers] = useState<Volunteer[]>([]);
  const [adminAllCharges, setAdminAllCharges] = useState<BillingCharge[]>([]);
  const [adminAllReports, setAdminAllReports] = useState<CheckInReport[]>([]);

  // Optimization control
  const [optimizeRequestNonce, setOptimizeRequestNonce] = useState(0);
  const pendingOptimizeRef = useRef(false);

  const [dataLoading, setDataLoading] = useState(false);
  const [verifyingBusy, setVerifyingBusy] = useState(false);

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Public workspace settings fetch
  useEffect(() => {
    loadWorkspaceSettings()
      .then((ws) => setWorkspaceSettings(ws))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setDismissedAnnouncement(false);
  }, [workspaceSettings.announcementText, workspaceSettings.announcementEnabled]);

  useEffect(() => {
    const onQuota = () => setQuotaBannerVisible(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const isAdmin = useMemo(() => {
    if (!user || !user.emailVerified) return false;
    return profile?.role === 'admin' || user.email === BOOTSTRAP_ADMIN_EMAIL;
  }, [user, profile]);

  const effectiveProfile = impersonatedUser ?? profile;
  const activeOwnerUid = impersonatedUser?.uid ?? user?.uid ?? '';

  const effectiveRole: UserRole = useMemo(() => {
    if (impersonatedUser) return impersonatedUser.role;
    if (isAdmin) return adminViewAs;
    return profile?.role === 'volunteer' ? 'volunteer' : 'shliach';
  }, [impersonatedUser, isAdmin, adminViewAs, profile?.role]);

  // Strict view flags: Shliach/Volunteers never get Admin powers, while signed-in Admin can enable Edit Mode on any preview page
  const canUseEditMode = isAdmin && !impersonatedUser;
  const isAdminView = canUseEditMode && adminViewAs === 'admin';
  const isVolunteerMode = effectiveRole === 'volunteer';

  // Enforce strict role tab guards: Volunteers ONLY do routes; Shliach NEVER sees Admin tab
  useEffect(() => {
    if (isVolunteerMode) {
      if (activeTab !== 'drive') {
        setActiveTab('drive');
      }
      return;
    }
    if (!isAdminView && activeTab === 'admin') {
      setActiveTab('projects');
    }
  }, [isVolunteerMode, isAdminView, activeTab]);

  // Helper to log history without interrupting UX
  const logHistory = useCallback(
    async (params: {
      ownerUid?: string;
      action: string;
      entityType: ActivityEntityType;
      entityId?: string;
      entityLabel: string;
      details?: string;
    }) => {
      if (!user) return;
      const entry = await recordActivityLog({
        ownerUid: params.ownerUid || activeOwnerUid || user.uid,
        actorUid: user.uid,
        actorEmail: user.email || undefined,
        actorName: profile?.displayName || user.displayName || user.email || 'User',
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        entityLabel: params.entityLabel,
        details: params.details,
      });
      if (entry) {
        setActivityLogs((prev) => [entry, ...prev]);
      }
    },
    [user, activeOwnerUid, profile?.displayName]
  );

  // Single Active Session Lock subscription
  useEffect(() => {
    if (!sessionClaimedUid || !user?.emailVerified) return;
    const unsub = subscribeToActiveSession(
      sessionClaimedUid,
      (remoteSession, hasPendingWrites) => {
        if (hasPendingWrites || signingOutManuallyRef.current) return;
        if (!remoteSession || remoteSession.sessionId !== tabSessionIdRef.current) {
          signingOutManuallyRef.current = true;
          setSessionClaimedUid(null);
          setSessionNotice(
            'You were signed out because this account signed in on another browser/device, or an admin reset the session. Only one active sign-in is allowed at a time.'
          );
          void signOut(auth).finally(() => {
            signingOutManuallyRef.current = false;
          });
        }
      }
    );
    return () => unsub();
  }, [sessionClaimedUid, user?.emailVerified]);

  const loadWorkspaceData = useCallback(
    async (currentUser: User) => {
      if (!currentUser.emailVerified) return;
      setDataLoading(true);
      try {
        const portalChoice =
          (localStorage.getItem('mivtzah_portal_choice') as PortalChoice | null) || 'shliach';
        const isSignUp = localStorage.getItem('mivtzah_is_signup') === '1';
        localStorage.removeItem('mivtzah_is_signup');

        const userProf = await ensureUserProfile(currentUser, portalChoice);
        const adminFlag =
          userProf.role === 'admin' || currentUser.email === BOOTSTRAP_ADMIN_EMAIL;

        // Enforce Shliach vs Volunteer portal lock for non-admin accounts on sign-in
        if (!adminFlag && !isSignUp && userProf.role !== portalChoice) {
          const registeredLabel = userProf.role === 'volunteer' ? 'Volunteer' : 'Shliach';
          signingOutManuallyRef.current = true;
          await signOut(auth);
          signingOutManuallyRef.current = false;
          setSessionNotice(
            `This email is registered as a ${registeredLabel} account. Please select "${registeredLabel}" above to sign in.`
          );
          return;
        }

        setProfile(userProf);
        if (adminFlag) {
          setAdminViewAs(portalChoice === 'volunteer' ? 'volunteer' : 'admin');
        }

        // Claim Single Active Session Lock
        const storageKey = `mivtzah_tab_session_${currentUser.uid}`;
        let tabSessionId = sessionStorage.getItem(storageKey);
        if (!tabSessionId) {
          tabSessionId = `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
          sessionStorage.setItem(storageKey, tabSessionId);
        }
        tabSessionIdRef.current = tabSessionId;
        const deviceLabel =
          (typeof navigator !== 'undefined' && navigator.userAgent.slice(0, 120)) || 'Web Browser';
        await claimActiveUserSession(currentUser.uid, tabSessionId, deviceLabel);
        setSessionNotice(null);
        setSessionClaimedUid(currentUser.uid);

        const [
          wsSettings,
          loadedProjects,
          loadedCustomTypes,
          loadedLists,
          loadedAddresses,
          ownedRoutes,
          assignedRoutes,
          loadedVolunteers,
          loadedPromos,
          ownerReports,
          volunteerReports,
          usersList,
        ] = await Promise.all([
          loadWorkspaceSettings(),
          loadProjects(currentUser.uid),
          loadCustomProjectTypes(currentUser.uid),
          loadContactLists(currentUser.uid),
          loadSavedAddresses(currentUser.uid),
          loadRoutes(currentUser.uid),
          currentUser.email ? loadAssignedRoutesForVolunteer(currentUser.email) : Promise.resolve([]),
          loadVolunteers(currentUser.uid),
          loadPromoCodes(currentUser.uid, adminFlag),
          loadCheckInReports(currentUser.uid, false),
          loadCheckInReports(currentUser.uid, true),
          adminFlag ? loadAllUserProfiles() : Promise.resolve([]),
        ]);

        const [
          logsRes,
          sessionsRes,
          allProjRes,
          allRoutesRes,
          allVolsRes,
          allChgRes,
          allRepRes,
        ] = await Promise.allSettled([
          loadActivityLogs(currentUser.uid, adminFlag),
          adminFlag ? loadAllUserSessions() : Promise.resolve([]),
          adminFlag ? loadAllProjectsAdmin() : Promise.resolve([]),
          adminFlag ? loadAllRoutesAdmin() : Promise.resolve([]),
          adminFlag ? loadAllVolunteersAdmin() : Promise.resolve([]),
          adminFlag ? loadAllBillingChargesAdmin() : Promise.resolve([]),
          adminFlag ? loadAllCheckInReportsAdmin() : Promise.resolve([]),
        ]);

        setWorkspaceSettings(wsSettings);
        setCustomProjectTypes(loadedCustomTypes);
        setSavedAddresses(loadedAddresses);
        setVolunteers(loadedVolunteers);
        setPromoCodes(loadedPromos);
        setReports(mergeById(ownerReports, volunteerReports));
        setAllUsers(usersList);
        setActivityLogs(logsRes.status === 'fulfilled' ? logsRes.value : []);
        setActiveSessions(sessionsRes.status === 'fulfilled' ? sessionsRes.value : []);
        setAdminAllProjects(allProjRes.status === 'fulfilled' ? allProjRes.value : []);
        setAdminAllRoutes(allRoutesRes.status === 'fulfilled' ? allRoutesRes.value : []);
        setAdminAllVolunteers(allVolsRes.status === 'fulfilled' ? allVolsRes.value : []);
        setAdminAllCharges(allChgRes.status === 'fulfilled' ? allChgRes.value : []);
        setAdminAllReports(allRepRes.status === 'fulfilled' ? allRepRes.value : []);

        let finalProjects = loadedProjects;
        let finalLists = loadedLists;
        let finalRoutes = mergeById(ownedRoutes, assignedRoutes);

        // First-time workspace bootstrap ONLY for Shliach / Admin organizers
        const isPureVolunteer = !adminFlag && userProf.role === 'volunteer';
        if (!isPureVolunteer) {
          if (finalLists.length === 0) {
            const starterList = await createContactList(
              currentUser.uid,
              'Neighborhood Contacts',
              'Main outreach address directory'
            );
            finalLists = [starterList];
          }

          if (finalProjects.length === 0 && assignedRoutes.length === 0) {
            const teffilinPreset = BUILTIN_PROJECT_TYPES[0];
            const starterProj = await createProject(
              currentUser.uid,
              'Community Mivtzah Drive',
              'First route campaign with no-doubles enforcement',
              {
                projectTypeId: teffilinPreset.id,
                projectTypeName: teffilinPreset.name,
                customFields: teffilinPreset.customFields,
                personStatuses: teffilinPreset.personStatuses,
              }
            );
            finalProjects = [starterProj];

            if (finalRoutes.length === 0) {
              const starterRoute = await createRoute({
                ownerUid: currentUser.uid,
                projectId: starterProj.id,
                title: 'Morning Route 1',
                travelMode: wsSettings.defaultTravelMode || 'DRIVING',
              });
              finalRoutes = [starterRoute];
            }
          }
        }

        let finalAddresses = loadedAddresses;

        // One-time auto-seed of 500 Ashland, OR sample addresses for the organizer workspace
        if (!isPureVolunteer && adminFlag) {
          const seedKey = `mivtzah_ashland_500_seeded_v1_${currentUser.uid}`;
          const alreadySeeded =
            typeof window !== 'undefined' && window.localStorage.getItem(seedKey) === '1';
          const existingSampleList = finalLists.find(
            (l) => l.name === ASHLAND_SAMPLE_LIST_NAME
          );
          const existingSampleCount = existingSampleList
            ? finalAddresses.filter((a) => a.listId === existingSampleList.id).length
            : 0;

          if (!alreadySeeded && existingSampleCount < 500) {
            try {
              const targetList =
                existingSampleList ??
                (await createContactList(
                  currentUser.uid,
                  ASHLAND_SAMPLE_LIST_NAME,
                  '500 sample residential addresses across Ashland, OR 97520'
                ));
              if (!existingSampleList) {
                finalLists = [targetList, ...finalLists];
              }
              const sampleItems = generateAshlandSampleAddresses();
              const { added } = await addSavedAddressesBatch(
                currentUser.uid,
                targetList.id,
                sampleItems,
                finalAddresses
              );
              if (added.length > 0) {
                finalAddresses = [...added, ...finalAddresses];
              }
              if (typeof window !== 'undefined') {
                window.localStorage.setItem(seedKey, '1');
              }
            } catch (seedErr) {
              console.error('Ashland sample seed error:', seedErr);
            }
          } else if (existingSampleCount >= 500 && typeof window !== 'undefined') {
            window.localStorage.setItem(seedKey, '1');
          }
        }

        setSavedAddresses(finalAddresses);
        setContactLists(finalLists);
        setProjects(finalProjects);
        setRoutes(finalRoutes);

        setActiveProjectId((prev) => {
          if (prev && finalProjects.some((p) => p.id === prev)) return prev;
          return finalProjects[0]?.id || '';
        });

        setActiveRouteId((prev) => {
          if (prev && finalRoutes.some((r) => r.id === prev)) return prev;
          return finalRoutes[0]?.id || '';
        });
      } catch (err) {
        console.error('Failed to load workspace:', err);
        showToast(
          err instanceof Error ? err.message : 'Unable to load workspace data.',
          'error'
        );
      } finally {
        setDataLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        void loadWorkspaceData(nextUser);
      } else {
        setSessionClaimedUid(null);
        setProfile(null);
        setImpersonatedUser(null);
        setProjects([]);
        setRoutes([]);
        setStops([]);
        setSavedAddresses([]);
        setActivityLogs([]);
        setEditMode(false);
      }
    });
    return () => unsub();
  }, [loadWorkspaceData]);

  const switchAccountScope = useCallback(
    async (targetUid: string, targetEmail: string, isTargetAdmin: boolean) => {
      setDataLoading(true);
      try {
        const [
          loadedProjects,
          loadedCustomTypes,
          loadedLists,
          loadedAddresses,
          ownedRoutes,
          assignedRoutes,
          loadedVolunteers,
          ownerReports,
          volunteerReports,
        ] = await Promise.all([
          loadProjects(targetUid),
          loadCustomProjectTypes(targetUid),
          loadContactLists(targetUid),
          loadSavedAddresses(targetUid),
          loadRoutes(targetUid),
          targetEmail ? loadAssignedRoutesForVolunteer(targetEmail) : Promise.resolve([]),
          loadVolunteers(targetUid),
          loadCheckInReports(targetUid, false),
          loadCheckInReports(targetUid, true),
        ]);
        const finalRoutes = mergeById(ownedRoutes, assignedRoutes);
        setProjects(loadedProjects);
        setCustomProjectTypes(loadedCustomTypes);
        setContactLists(loadedLists);
        setSavedAddresses(loadedAddresses);
        setRoutes(finalRoutes);
        setVolunteers(loadedVolunteers);
        setReports(mergeById(ownerReports, volunteerReports));
        setActiveProjectId(loadedProjects[0]?.id || '');
        setActiveRouteId(finalRoutes[0]?.id || '');
        if (isTargetAdmin) {
          const logs = await loadActivityLogs(targetUid, true).catch(() => []);
          setActivityLogs(logs);
        }
      } catch (err) {
        console.error('Failed switching account scope:', err);
        showToast('Could not load account workspace data.', 'error');
      } finally {
        setDataLoading(false);
      }
    },
    [showToast]
  );

  async function handleImpersonateUser(targetUser: UserProfile) {
    if (!isAdmin || !user) return;
    setEditMode(false);
    setImpersonatedUser(targetUser);
    setActiveTab(targetUser.role === 'volunteer' ? 'drive' : 'projects');
    await switchAccountScope(targetUser.uid, targetUser.email, false);
    showToast(`Logged into ${targetUser.displayName} (${targetUser.email}).`);
  }

  async function handleExitImpersonation() {
    if (!user) return;
    setImpersonatedUser(null);
    setAdminViewAs('admin');
    setActiveTab('admin');
    await switchAccountScope(user.uid, user.email || '', true);
    showToast('Returned to your Admin account.');
  }

  async function handleSignOut() {
    signingOutManuallyRef.current = true;
    try {
      setImpersonatedUser(null);
      if (user) {
        await clearActiveUserSession(user.uid);
        sessionStorage.removeItem(`mivtzah_tab_session_${user.uid}`);
      }
      setSessionClaimedUid(null);
      await signOut(auth);
    } finally {
      signingOutManuallyRef.current = false;
    }
  }

  const activeRoute = useMemo(
    () => routes.find((r) => r.id === activeRouteId) ?? routes[0] ?? null,
    [routes, activeRouteId]
  );

  const activeProject = useMemo(() => {
    if (activeRoute) {
      const fromRoute = projects.find((p) => p.id === activeRoute.projectId);
      if (fromRoute) return fromRoute;
    }
    return projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;
  }, [projects, activeProjectId, activeRoute]);

  function handleSelectRouteUnified(rid: string) {
    setActiveRouteId(rid);
    const selected = routes.find((r) => r.id === rid);
    if (selected) {
      setActiveProjectId(selected.projectId);
    }
  }

  // Sync activeProject's dedupe lock map
  useEffect(() => {
    if (!activeProject || !user?.emailVerified) {
      setProjectAssignedMap({});
      return;
    }
    let cancelled = false;
    loadProjectAssignedAddresses(activeProject.id)
      .then((map) => {
        if (!cancelled) setProjectAssignedMap(map);
      })
      .catch((err) => {
        console.error('Failed loading project dedupe locks:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProject, user?.emailVerified]);

  // Sync activeRoute stops
  useEffect(() => {
    if (!activeRoute || !user?.emailVerified) {
      setStops([]);
      return;
    }
    let cancelled = false;
    loadRouteStops(activeRoute.id)
      .then((loaded) => {
        if (!cancelled) setStops(loaded);
      })
      .catch((err) => {
        console.error('Failed loading route stops:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRoute?.id, user?.emailVerified]);

  // --- Inline Admin Edit Helpers ---

  const handleSaveTextOverride = useCallback(
    async (key: string, value: string) => {
      if (!user) return;
      const nextOverrides = { ...(workspaceSettings.textOverrides || {}) };
      if (value.trim()) {
        nextOverrides[key] = value.trim();
      } else {
        delete nextOverrides[key];
      }
      const nextBrandTitle =
        key === 'brand_title'
          ? value.trim() || 'Mivtzah Route'
          : workspaceSettings.brandTitle;
      const saved = await saveWorkspaceSettings(user.uid, {
        ...workspaceSettings,
        brandTitle: nextBrandTitle,
        textOverrides: nextOverrides,
      });
      setWorkspaceSettings(saved);
      void logHistory({
        action: 'edited text override',
        entityType: 'settings',
        entityId: key,
        entityLabel: key,
        details: value.trim() || 'Reset to default',
      });
      showToast('Saved live text change.');
    },
    [user, workspaceSettings, logHistory, showToast]
  );

  const handleSavePriceOverride = useCallback(
    async (key: string, valueUsd: number | null) => {
      if (!user) return;
      const nextPrices = { ...(workspaceSettings.priceOverrides || {}) };
      if (valueUsd === null) {
        delete nextPrices[key];
      } else {
        nextPrices[key] = Math.max(0, Math.round(valueUsd * 100) / 100);
      }
      const saved = await saveWorkspaceSettings(user.uid, {
        ...workspaceSettings,
        priceOverrides: nextPrices,
      });
      setWorkspaceSettings(saved);
      void logHistory({
        action: valueUsd === null ? 'reset price override' : 'edited price override',
        entityType: 'settings',
        entityId: key,
        entityLabel: key,
        details: valueUsd === null ? 'Reset to default' : `$${valueUsd.toFixed(2)}`,
      });
      showToast(
        valueUsd === null
          ? 'Reset price back to default.'
          : `Saved live price ($${valueUsd.toFixed(2)}).`
      );
    },
    [user, workspaceSettings, logHistory, showToast]
  );

  const handleSavePricingConfig = useCallback(
    async (updates: {
      priceOverrides: Record<string, number>;
      planOverrides: Record<string, PlanOverrideConfig>;
      itemDiscounts: Record<string, ItemDiscountConfig>;
    }) => {
      if (!user) return;
      const saved = await saveWorkspaceSettings(user.uid, {
        ...workspaceSettings,
        priceOverrides: updates.priceOverrides,
        planOverrides: updates.planOverrides,
        itemDiscounts: updates.itemDiscounts,
      });
      setWorkspaceSettings(saved);
      void logHistory({
        action: 'updated plans, pricing & discounts',
        entityType: 'settings',
        entityId: 'workspace',
        entityLabel: 'Plans & Pricing',
      });
      showToast('Saved plans, pricing, and discounts live.');
    },
    [user, workspaceSettings, logHistory, showToast]
  );

  const adminEditContextValue = useMemo(
    () => ({
      isAdmin: canUseEditMode,
      editMode: canUseEditMode && editMode,
      textOverrides: workspaceSettings.textOverrides || {},
      priceOverrides: workspaceSettings.priceOverrides || {},
      getText: (key: string, fallback: string) =>
        workspaceSettings.textOverrides?.[key] ?? fallback,
      getPrice: (key: string, fallbackUsd: number) => {
        const override = workspaceSettings.priceOverrides?.[key];
        return typeof override === 'number' ? override : fallbackUsd;
      },
      onSaveTextOverride: handleSaveTextOverride,
      onSavePriceOverride: handleSavePriceOverride,
    }),
    [
      canUseEditMode,
      editMode,
      workspaceSettings.textOverrides,
      workspaceSettings.priceOverrides,
      handleSaveTextOverride,
      handleSavePriceOverride,
    ]
  );

  // --- Handlers: Projects & Types ---

  async function handleCreateProject(payload: {
    name: string;
    description: string;
    projectTypeId: string;
    projectTypeName: string;
    customFields: ProjectFieldDefinition[];
    personStatuses: string[];
    saveAsCustomTemplate?: boolean;
  }) {
    if (!user) return;
    const limits = getPlanLimits(
      effectiveProfile?.plan,
      effectiveProfile?.compedAccess,
      effectiveProfile ?? undefined,
      workspaceSettings.planOverrides
    );
    if (
      !isAdmin &&
      !effectiveProfile?.compedAccess &&
      limits.maxProjectsNum !== null &&
      projects.length >= limits.maxProjectsNum
    ) {
      showToast(
        `${limits.name} tier allows up to ${limits.maxProjectsNum} project${limits.maxProjectsNum === 1 ? '' : 's'}. Upgrade under Settings -> Plans & Payment.`,
        'error'
      );
      setActiveTab('settings_plans');
      return;
    }
    const created = await createProject(activeOwnerUid, payload.name, payload.description, {
      projectTypeId: payload.projectTypeId,
      projectTypeName: payload.projectTypeName,
      customFields: payload.customFields,
      personStatuses: payload.personStatuses,
    });
    if (payload.saveAsCustomTemplate) {
      const tpl = await createCustomProjectType(activeOwnerUid, {
        name: payload.projectTypeName,
        description: payload.description,
        customFields: payload.customFields,
        personStatuses: payload.personStatuses,
      });
      setCustomProjectTypes((prev) => [tpl, ...prev]);
    }
    const starterRoute = await createRoute({
      ownerUid: activeOwnerUid,
      projectId: created.id,
      title: `${created.name} · Route 1`,
      travelMode: workspaceSettings.defaultTravelMode || 'DRIVING',
    });
    setProjects((prev) => [created, ...prev]);
    setAdminAllProjects((prev) => [created, ...prev]);
    setRoutes((prev) => [starterRoute, ...prev]);
    setAdminAllRoutes((prev) => [starterRoute, ...prev]);
    setActiveProjectId(created.id);
    setActiveRouteId(starterRoute.id);
    void logHistory({
      action: 'created project',
      entityType: 'project',
      entityId: created.id,
      entityLabel: created.name,
      details: payload.projectTypeName,
    });
    showToast(`Created project "${created.name}" (${payload.projectTypeName}).`);
  }

  async function handleDuplicateProject(sourceProject: Project) {
    if (!user) return;
    const limits = getPlanLimits(
      effectiveProfile?.plan,
      effectiveProfile?.compedAccess,
      effectiveProfile ?? undefined,
      workspaceSettings.planOverrides
    );
    if (
      !isAdmin &&
      !effectiveProfile?.compedAccess &&
      limits.maxProjectsNum !== null &&
      projects.length >= limits.maxProjectsNum
    ) {
      showToast(
        `${limits.name} tier allows up to ${limits.maxProjectsNum} project${limits.maxProjectsNum === 1 ? '' : 's'}. Upgrade under Settings -> Plans & Payment.`,
        'error'
      );
      setActiveTab('settings_plans');
      return;
    }
    const sourceRoutes = routes.filter((r) => r.projectId === sourceProject.id);
    const { createdProject, createdRoutes } = await duplicateProjectWithRoutes({
      ownerUid: activeOwnerUid,
      sourceProject,
      sourceRoutes,
    });
    setProjects((prev) => [createdProject, ...prev]);
    setAdminAllProjects((prev) => [createdProject, ...prev]);
    if (createdRoutes.length > 0) {
      setRoutes((prev) => [...createdRoutes, ...prev]);
      setAdminAllRoutes((prev) => [...createdRoutes, ...prev]);
    }
    void logHistory({
      action: 'duplicated project',
      entityType: 'project',
      entityId: createdProject.id,
      entityLabel: createdProject.name,
      details: `Copied ${createdRoutes.length} route(s) from ${sourceProject.name}`,
    });
    showToast(
      `Duplicated "${sourceProject.name}" as "${createdProject.name}" (${createdRoutes.length} route${createdRoutes.length === 1 ? '' : 's'}).`
    );
  }

  async function handleAddContactsToProject(projectId: string, newContactIds: string[]) {
    if (!user || newContactIds.length === 0) return;
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const existing = target.contactIds || [];
    const merged = Array.from(new Set([...existing, ...newContactIds]));
    const addedCount = merged.length - existing.length;
    if (addedCount === 0) {
      showToast(`All selected contacts are already in "${target.name}".`);
      return;
    }
    const saved = await updateProjectContacts(projectId, merged);
    setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, contactIds: saved } : p)));
    setAdminAllProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, contactIds: saved } : p))
    );
    void logHistory({
      action: `added ${addedCount} contact(s) to project`,
      entityType: 'project',
      entityId: projectId,
      entityLabel: target.name,
    });
    showToast(`Added ${addedCount} contact${addedCount === 1 ? '' : 's'} to "${target.name}".`);
  }

  async function handleRemoveContactsFromProject(projectId: string, removeIds: string[]) {
    if (!user || removeIds.length === 0) return;
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    const removeSet = new Set(removeIds);
    const nextIds = (target.contactIds || []).filter((id) => !removeSet.has(id));
    const saved = await updateProjectContacts(projectId, nextIds);
    setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, contactIds: saved } : p)));
    setAdminAllProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, contactIds: saved } : p))
    );
    showToast(`Removed ${removeIds.length} contact${removeIds.length === 1 ? '' : 's'} from "${target.name}".`);
  }

  async function handleAddProjectContactsToRoute(
    contacts: SavedAddress[],
    targetRouteId: string | '__new__',
    newRouteTitle?: string
  ) {
    if (!user || !activeProject || contacts.length === 0) return;
    if (targetRouteId === '__new__') {
      const title =
        newRouteTitle?.trim() || `${activeProject.name} · Route ${routes.filter((r) => r.projectId === activeProject.id).length + 1}`;
      await handleCreateNewRouteFromArea(contacts, title);
      return;
    }
    const targetRoute = routes.find((r) => r.id === targetRouteId);
    if (!targetRoute) {
      showToast('Select a route first.', 'error');
      return;
    }
    const res = await addCandidatesToRoute(
      targetRoute,
      targetRoute.stopsCount,
      contacts.map((c) => ({
        label: c.label,
        address: c.formattedAddress,
        contactName: c.contactName,
        lat: c.lat,
        lng: c.lng,
        placeId: c.placeId,
        accessTag: c.accessTag,
        gateCode: c.gateCode,
      }))
    );
    setActiveRouteId(targetRoute.id);
    if (res.addedCount > 0 && res.skippedCount === 0) {
      showToast(`Added ${res.addedCount} stop${res.addedCount === 1 ? '' : 's'} to "${targetRoute.title}".`);
    } else if (res.addedCount > 0 && res.skippedCount > 0) {
      showToast(
        `Added ${res.addedCount} stop${res.addedCount === 1 ? '' : 's'} to "${targetRoute.title}" (${res.skippedCount} already in project).`
      );
    } else if (res.skippedCount > 0) {
      showToast('All selected contacts are already assigned to a route in this project.', 'error');
    }
  }

  async function handleDuplicateRouteToProject(
    sourceRoute: RoutePlan,
    targetProjectId: string,
    newTitle: string
  ) {
    if (!user) return;
    const targetProject = projects.find((p) => p.id === targetProjectId);
    if (!targetProject) {
      showToast('Select a valid target project.', 'error');
      return;
    }
    const res = await duplicateRouteToProject({
      ownerUid: activeOwnerUid,
      sourceRoute,
      targetProjectId,
      newTitle,
      existingTargetAssignedMap:
        targetProjectId === activeProject?.id ? projectAssignedMap : undefined,
    });
    setRoutes((prev) => [res.createdRoute, ...prev]);
    setAdminAllRoutes((prev) => [res.createdRoute, ...prev]);
    if (targetProjectId === activeProject?.id && res.addedStops.length > 0) {
      setProjectAssignedMap((prev) => {
        const next = { ...prev };
        res.addedStops.forEach((s) => {
          next[s.dedupeKey] = {
            id: s.dedupeKey,
            projectId: targetProjectId,
            ownerUid: activeOwnerUid,
            routeId: res.createdRoute.id,
            routeTitle: res.createdRoute.title,
            normalizedAddress: s.address,
          };
        });
        return next;
      });
    }
    // Also ensure copied stop contacts appear in the target project's contacts list
    if (res.addedStops.length > 0) {
      const copiedKeys = new Set(res.addedStops.map((s) => s.dedupeKey));
      const matchingIds = savedAddresses
        .filter((a) => copiedKeys.has(a.normalizedKey))
        .map((a) => a.id);
      if (matchingIds.length > 0) {
        const merged = Array.from(new Set([...(targetProject.contactIds || []), ...matchingIds]));
        if (merged.length > (targetProject.contactIds || []).length) {
          const saved = await updateProjectContacts(targetProjectId, merged);
          setProjects((prev) =>
            prev.map((p) => (p.id === targetProjectId ? { ...p, contactIds: saved } : p))
          );
          setAdminAllProjects((prev) =>
            prev.map((p) => (p.id === targetProjectId ? { ...p, contactIds: saved } : p))
          );
        }
      }
    }
    void logHistory({
      action: 'copied route to project',
      entityType: 'route',
      entityId: res.createdRoute.id,
      entityLabel: res.createdRoute.title,
      details: `Into "${targetProject.name}" (${res.addedCount} stops)`,
    });
    showToast(
      `Copied "${res.createdRoute.title}" into "${targetProject.name}" (${res.addedCount} stop${res.addedCount === 1 ? '' : 's'} added${res.skippedCount > 0 ? `, ${res.skippedCount} skipped` : ''}).`
    );
  }

  async function handleUpdateProjectType(
    projectId: string,
    payload: {
      name?: string;
      description?: string;
      status?: 'active' | 'archived';
      projectTypeId: string;
      projectTypeName: string;
      customFields: ProjectFieldDefinition[];
      personStatuses: string[];
      saveAsCustomTemplate?: boolean;
    }
  ) {
    if (!user) return;
    await updateProjectTypeConfig(projectId, {
      name: payload.name,
      description: payload.description,
      status: payload.status,
      projectTypeId: payload.projectTypeId,
      projectTypeName: payload.projectTypeName,
      customFields: payload.customFields,
      personStatuses: payload.personStatuses,
    });
    if (payload.saveAsCustomTemplate) {
      const tpl = await createCustomProjectType(user.uid, {
        name: payload.projectTypeName,
        customFields: payload.customFields,
        personStatuses: payload.personStatuses,
      });
      setCustomProjectTypes((prev) => [tpl, ...prev]);
    }
    const patch = {
      ...(payload.name ? { name: payload.name } : {}),
      ...(typeof payload.description === 'string' ? { description: payload.description } : {}),
      ...(payload.status ? { status: payload.status } : {}),
      projectTypeId: payload.projectTypeId,
      projectTypeName: payload.projectTypeName,
      customFields: payload.customFields,
      personStatuses: payload.personStatuses,
    };
    setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, ...patch } : p)));
    setAdminAllProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, ...patch } : p)));
    void logHistory({
      action: 'edited project',
      entityType: 'project',
      entityId: projectId,
      entityLabel: payload.name || activeProject?.name || projectId,
      details: `${payload.projectTypeName}${payload.status ? ` (${payload.status})` : ''}`,
    });
    showToast(`Updated project "${payload.name || activeProject?.name || ''}".`);
  }

  async function handleDeleteProject(projectId: string) {
    const target =
      projects.find((p) => p.id === projectId) ||
      adminAllProjects.find((p) => p.id === projectId);
    await deleteProjectWithRoutes(projectId);
    const nextProjects = projects.filter((p) => p.id !== projectId);
    setProjects(nextProjects);
    setAdminAllProjects((prev) => prev.filter((p) => p.id !== projectId));
    setRoutes((prev) => prev.filter((r) => r.projectId !== projectId));
    setAdminAllRoutes((prev) => prev.filter((r) => r.projectId !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(nextProjects[0]?.id || '');
    }
    void logHistory({
      ownerUid: target?.ownerUid,
      action: 'deleted project',
      entityType: 'project',
      entityId: projectId,
      entityLabel: target?.name || projectId,
    });
    showToast(`Deleted project "${target?.name || projectId}" and its routes.`);
  }

  // --- Handlers: Custom Check-In Fields ---

  async function handleSaveAccountCheckInFields(fields: ProjectFieldDefinition[]) {
    if (!user) return;
    await updateUserAccountCheckInFields(activeOwnerUid, fields);
    if (impersonatedUser) {
      setImpersonatedUser((prev) => (prev ? { ...prev, accountCheckInFields: fields } : prev));
    } else {
      setProfile((prev) => (prev ? { ...prev, accountCheckInFields: fields } : prev));
    }
    showToast('Saved custom check-in fields.');
  }

  async function handleAssignFieldsToRoute(routeId: string, fields: ProjectFieldDefinition[]) {
    await updateRouteMetadata(routeId, { customCheckInFields: fields });
    setRoutes((prev) =>
      prev.map((r) => (r.id === routeId ? { ...r, customCheckInFields: fields } : r))
    );
    setAdminAllRoutes((prev) =>
      prev.map((r) => (r.id === routeId ? { ...r, customCheckInFields: fields } : r))
    );
    showToast(`Assigned ${fields.length} check-in field(s) to route.`);
  }

  // --- Handlers: Routes, Stops, Optimize from Start & Bulk Time ---

  async function handleCreateRoute(title: string, travelMode: TravelMode) {
    if (!user || !activeProject) return;
    const created = await createRoute({
      ownerUid: activeOwnerUid,
      projectId: activeProject.id,
      title,
      travelMode,
    });
    setRoutes((prev) => [created, ...prev]);
    setAdminAllRoutes((prev) => [created, ...prev]);
    setActiveRouteId(created.id);
    void logHistory({
      action: 'created route',
      entityType: 'route',
      entityId: created.id,
      entityLabel: created.title,
    });
    showToast(`Created route "${created.title}".`);
  }

  async function handleUpdateRouteMeta(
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
  ) {
    await updateRouteMetadata(routeId, updates);
    setRoutes((prev) => prev.map((r) => (r.id === routeId ? { ...r, ...updates } : r)));
    setAdminAllRoutes((prev) => prev.map((r) => (r.id === routeId ? { ...r, ...updates } : r)));
    if (updates.title || updates.status || updates.assignedVolunteerName !== undefined) {
      const r = routes.find((x) => x.id === routeId);
      void logHistory({
        action: 'edited route',
        entityType: 'route',
        entityId: routeId,
        entityLabel: updates.title || r?.title || routeId,
        details: updates.assignedVolunteerName
          ? `Assigned: ${updates.assignedVolunteerName}`
          : updates.status
          ? `Status: ${updates.status}`
          : undefined,
      });
    }
  }

  async function handleDeleteRoute(route: RoutePlan) {
    await deleteRouteWithStops(route);
    const nextRoutes = routes.filter((r) => r.id !== route.id);
    setRoutes(nextRoutes);
    setAdminAllRoutes((prev) => prev.filter((r) => r.id !== route.id));
    if (activeRouteId === route.id) {
      setActiveRouteId(nextRoutes[0]?.id || '');
      setStops([]);
    }
    if (activeProject?.id === route.projectId) {
      setProjectAssignedMap((prev) => {
        const next: Record<string, ProjectAssignedAddress> = {};
        Object.entries(prev).forEach(([k, v]) => {
          if (v.routeId !== route.id) next[k] = v;
        });
        return next;
      });
    }
    void logHistory({
      ownerUid: route.ownerUid,
      action: 'deleted route',
      entityType: 'route',
      entityId: route.id,
      entityLabel: route.title,
    });
    showToast(`Deleted route "${route.title}".`);
  }

  async function handleUpdateStopDetails(
    routeId: string,
    stopId: string,
    updates: {
      label?: string;
      contactName?: string;
      serviceMinutes?: number;
      accessTag?: AccessDetailTag;
      gateCode?: string;
    }
  ) {
    await updateRouteStopDetails(routeId, stopId, updates);
    setStops((prev) => prev.map((s) => (s.id === stopId ? { ...s, ...updates } : s)));
    void logHistory({
      action: 'edited stop',
      entityType: 'stop',
      entityId: stopId,
      entityLabel: updates.label || stops.find((s) => s.id === stopId)?.label || stopId,
    });
    showToast('Updated stop details.');
  }

  async function addCandidatesToRoute(
    targetRoute: RoutePlan,
    currentStopsCount: number,
    candidates: Array<{
      label: string;
      address: string;
      contactName?: string;
      lat: number;
      lng: number;
      placeId?: string;
      accessTag?: AccessDetailTag;
      gateCode?: string;
    }>,
    explicitProjectMap?: Record<string, ProjectAssignedAddress>
  ) {
    const activeMap =
      explicitProjectMap ??
      (targetRoute.projectId === activeProject?.id
        ? projectAssignedMap
        : await loadProjectAssignedAddresses(targetRoute.projectId));

    const limits = getPlanLimits(
      effectiveProfile?.plan,
      effectiveProfile?.compedAccess,
      effectiveProfile ?? undefined,
      workspaceSettings.planOverrides
    );
    if (!isAdmin && !effectiveProfile?.compedAccess && limits.maxStopsPerRouteNum !== null) {
      const newUniqueCount = candidates.filter(
        (c) => !activeMap[normalizeAddressKey(c.address, c.placeId)]
      ).length;
      if (newUniqueCount > 0 && currentStopsCount + newUniqueCount > limits.maxStopsPerRouteNum) {
        showToast(
          `Your limit allows up to ${limits.maxStopsPerRouteNum} stops per route. Use Auto-Divide or upgrade under Settings -> Plans & Payment.`,
          'error'
        );
        return { addedCount: 0, skippedCount: 0 };
      }
    }

    const { addedStops, skippedInProject } = await addStopsToRouteWithDedupe({
      route: targetRoute,
      currentStopsCount,
      projectAssignedMap: activeMap,
      defaultStopFeeCents: 0,
      defaultServiceMinutes: workspaceSettings.defaultServiceMinutes || 5,
      candidates,
    });

    if (addedStops.length > 0) {
      if (activeRoute?.id === targetRoute.id) {
        setStops((prev) => [...prev, ...addedStops]);
      }
      setRoutes((prev) =>
        prev.map((r) =>
          r.id === targetRoute.id ? { ...r, stopsCount: r.stopsCount + addedStops.length } : r
        )
      );
      if (activeProject?.id === targetRoute.projectId) {
        setProjectAssignedMap((prev) => {
          const next = { ...prev };
          addedStops.forEach((s) => {
            next[s.dedupeKey] = {
              id: s.dedupeKey,
              projectId: targetRoute.projectId,
              ownerUid: targetRoute.ownerUid,
              routeId: targetRoute.id,
              routeTitle: targetRoute.title,
              normalizedAddress: s.address,
            };
          });
          return next;
        });
      }
      void logHistory({
        action: `added ${addedStops.length} stop(s)`,
        entityType: 'stop',
        entityId: targetRoute.id,
        entityLabel: targetRoute.title,
      });
    }

    return { addedCount: addedStops.length, skippedCount: skippedInProject.length, skippedInProject };
  }

  async function handleAddSingleStopToRoute(payload: SelectedAddressPayload) {
    if (!activeRoute) return;
    const res = await addCandidatesToRoute(activeRoute, stops.length, [
      {
        label: payload.label,
        address: payload.formattedAddress,
        lat: payload.lat,
        lng: payload.lng,
        placeId: payload.placeId,
      },
    ]);
    if (res.addedCount > 0) {
      showToast(`Added stop to ${activeRoute.title}.`);
    } else if (res.skippedInProject && res.skippedInProject.length > 0) {
      showToast(
        `Blocked duplicate: already assigned on "${res.skippedInProject[0].existingRouteTitle}".`,
        'error'
      );
    }
  }

  async function handleAddAreaContactsToRoute(contacts: SavedAddress[], areaLabel: string) {
    if (!activeRoute) return;
    const res = await addCandidatesToRoute(
      activeRoute,
      stops.length,
      contacts.map((c) => ({
        label: c.label,
        address: c.formattedAddress,
        contactName: c.contactName,
        lat: c.lat,
        lng: c.lng,
        placeId: c.placeId,
        accessTag: c.accessTag,
        gateCode: c.gateCode,
      }))
    );
    if (areaLabel.trim()) {
      await updateRouteMetadata(activeRoute.id, { areaLabel: areaLabel.trim() });
    }
    if (res.addedCount > 0 && res.skippedCount === 0) {
      showToast(`Added ${res.addedCount} stop(s) to ${activeRoute.title}.`);
    } else if (res.addedCount > 0 && res.skippedCount > 0) {
      showToast(`Added ${res.addedCount} stop(s). Skipped ${res.skippedCount} already in project.`);
    } else if (res.skippedCount > 0) {
      showToast('All selected contacts are already assigned in this project.', 'error');
    }
  }

  async function handleCreateNewRouteFromArea(contacts: SavedAddress[], areaLabel: string) {
    if (!user || !activeProject) return;
    const limits = getPlanLimits(
      effectiveProfile?.plan,
      effectiveProfile?.compedAccess,
      effectiveProfile ?? undefined,
      workspaceSettings.planOverrides
    );
    if (
      !isAdmin &&
      !effectiveProfile?.compedAccess &&
      limits.maxStopsPerRouteNum !== null &&
      contacts.length > limits.maxStopsPerRouteNum
    ) {
      showToast(
        `Your limit allows up to ${limits.maxStopsPerRouteNum} stops per route. Use Auto-Divide or upgrade under Settings.`,
        'error'
      );
      return;
    }
    const title = areaLabel.trim() || `Zone Route ${routes.length + 1}`;
    const newRoute = await createRoute({
      ownerUid: activeOwnerUid,
      projectId: activeProject.id,
      title,
      areaLabel: title,
      travelMode: workspaceSettings.defaultTravelMode || 'DRIVING',
    });
    setRoutes((prev) => [newRoute, ...prev]);
    setActiveRouteId(newRoute.id);
    const res = await addCandidatesToRoute(
      newRoute,
      0,
      contacts.map((c) => ({
        label: c.label,
        address: c.formattedAddress,
        contactName: c.contactName,
        lat: c.lat,
        lng: c.lng,
        placeId: c.placeId,
        accessTag: c.accessTag,
        gateCode: c.gateCode,
      }))
    );
    showToast(`Created "${newRoute.title}" with ${res.addedCount} stops.`);
  }

  async function handleRemoveStop(stopToRemove: RouteStop) {
    if (!activeRoute) return;
    const remaining = stops
      .filter((s) => s.id !== stopToRemove.id)
      .map((s, idx) => ({ ...s, sequenceIndex: idx }));
    await removeStopFromRouteWithDedupe(activeRoute, stopToRemove, remaining);
    setStops(remaining);
    setRoutes((prev) =>
      prev.map((r) =>
        r.id === activeRoute.id
          ? {
              ...r,
              stopsCount: remaining.length,
              checkedInCount: remaining.filter((s) => s.checkedIn).length,
            }
          : r
      )
    );
    setProjectAssignedMap((prev) => {
      const next = { ...prev };
      delete next[stopToRemove.dedupeKey];
      return next;
    });
    void logHistory({
      action: 'deleted stop',
      entityType: 'stop',
      entityId: stopToRemove.id,
      entityLabel: stopToRemove.label,
      details: activeRoute.title,
    });
  }

  async function handleMoveStop(index: number, delta: -1 | 1) {
    if (!activeRoute) return;
    const target = index + delta;
    if (target < 0 || target >= stops.length) return;
    const next = [...stops];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    const reindexed = next.map((s, idx) => ({ ...s, sequenceIndex: idx }));
    setStops(reindexed);
    await reorderRouteStops(activeRoute.id, reindexed);
  }

  function handleOptimizeFastestRoute() {
    if (!activeRoute) return;
    if (startLocation && stops.length >= 2) {
      // First pre-order ALL stops using open-path optimization anchored at startLocation,
      // then let Google Routes fine-tune road-time intermediate order from startLocation!
      const preOrdered = optimizeStopsFromStart(startLocation, stops).map((s, idx) => ({
        ...s,
        sequenceIndex: idx,
      }));
      setStops(preOrdered);
      void reorderRouteStops(activeRoute.id, preOrdered);
      pendingOptimizeRef.current = true;
      setOptimizeRequestNonce((n) => n + 1);
      return;
    }
    if (stops.length < 3) return;
    pendingOptimizeRef.current = true;
    setOptimizeRequestNonce((n) => n + 1);
  }

  const handleRouteComputed = useCallback(
    (result: RouteComputedResult) => {
      if (!activeRoute) return;

      if (pendingOptimizeRef.current) {
        pendingOptimizeRef.current = false;
        if (startLocation && stops.length >= 2) {
          const intermediatesCount = stops.length - 1;
          if (
            result.optimizedIntermediateIndices &&
            result.optimizedIntermediateIndices.length === intermediatesCount
          ) {
            const reordered = [
              ...result.optimizedIntermediateIndices.map((idx) => stops[idx]),
              stops[stops.length - 1],
            ].map((s, idx) => ({ ...s, sequenceIndex: idx }));
            const orderChanged = reordered.some((s, idx) => s.id !== stops[idx].id);
            if (orderChanged) {
              setStops(reordered);
              void reorderRouteStops(activeRoute.id, reordered);
            }
          }
          showToast(`Optimized route from ${startLocation.label}.`);
        } else if (stops.length >= 3) {
          const intermediatesCount = stops.length - 2;
          const indices =
            result.optimizedIntermediateIndices &&
            result.optimizedIntermediateIndices.length === intermediatesCount
              ? result.optimizedIntermediateIndices
              : twoOptOptimizeIntermediates(stops[0], stops.slice(1, -1), stops[stops.length - 1]);

          const reordered = [
            stops[0],
            ...indices.map((idx) => stops[idx + 1]),
            stops[stops.length - 1],
          ].map((s, idx) => ({ ...s, sequenceIndex: idx }));

          const orderChanged = reordered.some((s, idx) => s.id !== stops[idx].id);
          if (orderChanged) {
            setStops(reordered);
            void reorderRouteStops(activeRoute.id, reordered);
            showToast('Route optimized for fastest travel time.');
          } else {
            showToast('Stops are already in the fastest order.');
          }
        }
      }

      const changed =
        activeRoute.distanceMeters !== result.distanceMeters ||
        activeRoute.durationSeconds !== result.durationSeconds ||
        activeRoute.estimatedChargeCents !== 0;

      if (changed) {
        setRoutes((prev) =>
          prev.map((r) =>
            r.id === activeRoute.id
              ? {
                  ...r,
                  distanceMeters: result.distanceMeters,
                  durationSeconds: result.durationSeconds,
                  estimatedChargeCents: 0,
                }
              : r
          )
        );
        if (isAdmin || activeRoute.ownerUid === user?.uid) {
          void updateRouteMetadata(activeRoute.id, {
            distanceMeters: result.distanceMeters,
            durationSeconds: result.durationSeconds,
            estimatedChargeCents: 0,
          });
        }
      }
    },
    [activeRoute, stops, startLocation, isAdmin, user?.uid, showToast]
  );

  async function handleBulkUpdateStopTime(stopIds: string[], serviceMinutes: number) {
    if (!activeRoute || stopIds.length === 0) return;
    await bulkUpdateStopsServiceTime(activeRoute.id, stopIds, serviceMinutes);
    setStops((prev) =>
      prev.map((s) => (stopIds.includes(s.id) ? { ...s, serviceMinutes } : s))
    );
    showToast(`Updated ${stopIds.length} stops to ${serviceMinutes} min.`);
  }

  // --- Handlers: Check-In & 1-Tap Quick Done ---

  async function handleQuickMarkDone(stop: RouteStop) {
    if (!user || !activeRoute) return;
    const matchingAddressIds = savedAddresses
      .filter((a) => a.normalizedKey === stop.dedupeKey)
      .map((a) => a.id);

    const createdReport = await checkInAtStop({
      route: activeRoute,
      stop,
      allStops: stops,
      actorUid: user.uid,
      actorName: profile?.displayName || user.displayName || user.email || 'Volunteer',
      actorEmail: user.email || undefined,
      outcome: 'completed',
      personStatus: stop.personStatus,
      customFieldValues: stop.customFieldValues,
      accessTag: stop.accessTag || 'none',
      gateCode: stop.gateCode || '',
      note: '',
      matchingAddressIds,
    });

    setStops((prev) =>
      prev.map((s) =>
        s.id === stop.id
          ? {
              ...s,
              checkedIn: true,
              checkedInAt: new Date().toISOString(),
              checkedInByUid: user.uid,
              checkedInByName: profile?.displayName || user.displayName || 'Volunteer',
              checkInOutcome: 'completed',
            }
          : s
      )
    );

    const nextCheckedInCount = stops.filter((s) => s.id === stop.id || s.checkedIn).length;
    setRoutes((prev) =>
      prev.map((r) =>
        r.id === activeRoute.id
          ? {
              ...r,
              checkedInCount: nextCheckedInCount,
              status: nextCheckedInCount >= stops.length ? 'completed' : 'active',
            }
          : r
      )
    );

    setReports((prev) => [createdReport, ...prev]);
    setAdminAllReports((prev) => [createdReport, ...prev]);
    void logHistory({
      ownerUid: activeRoute.ownerUid,
      action: 'marked stop done',
      entityType: 'checkin',
      entityId: createdReport.id,
      entityLabel: stop.label,
      details: 'completed',
    });
    showToast(`Marked ${stop.label} complete.`);
  }

  async function handleConfirmCheckIn(submission: CheckInSubmission, advanceToNext?: boolean) {
    if (!user || !activeRoute || !checkInTargetStop) return;
    const currentTarget = checkInTargetStop;
    const matchingAddressIds = savedAddresses
      .filter((a) => a.normalizedKey === currentTarget.dedupeKey)
      .map((a) => a.id);

    const createdReport = await checkInAtStop({
      route: activeRoute,
      stop: currentTarget,
      allStops: stops,
      actorUid: user.uid,
      actorName: profile?.displayName || user.displayName || user.email || 'Volunteer',
      actorEmail: user.email || undefined,
      outcome: submission.outcome,
      personStatus: submission.personStatus,
      customFieldValues: submission.customFieldValues,
      accessTag: submission.accessTag,
      gateCode: submission.gateCode,
      note: submission.note,
      matchingAddressIds,
    });

    const nextStops = stops.map((s) =>
      s.id === currentTarget.id
        ? {
            ...s,
            checkedIn: true,
            checkedInAt: new Date().toISOString(),
            checkedInByUid: user.uid,
            checkedInByName: profile?.displayName || user.displayName || 'Volunteer',
            checkInOutcome: submission.outcome,
            personStatus: submission.personStatus,
            customFieldValues: submission.customFieldValues,
            accessTag: submission.outcome === 'moved' ? 'moved' : submission.accessTag,
            gateCode: submission.gateCode,
            checkInNote: submission.note,
          }
        : s
    );
    setStops(nextStops);

    const nextCheckedInCount = nextStops.filter((s) => s.checkedIn).length;
    setRoutes((prev) =>
      prev.map((r) =>
        r.id === activeRoute.id
          ? {
              ...r,
              checkedInCount: nextCheckedInCount,
              status: nextCheckedInCount >= nextStops.length ? 'completed' : 'active',
            }
          : r
      )
    );

    if (matchingAddressIds.length > 0 && user.uid === activeRoute.ownerUid) {
      setSavedAddresses((prev) =>
        prev.map((a) =>
          matchingAddressIds.includes(a.id)
            ? {
                ...a,
                accessTag:
                  submission.outcome === 'moved'
                    ? 'moved'
                    : submission.accessTag !== 'none'
                    ? submission.accessTag
                    : a.accessTag,
                gateCode: submission.gateCode || a.gateCode,
                personStatus: submission.personStatus || a.personStatus,
              }
            : a
        )
      );
    }

    setReports((prev) => [createdReport, ...prev]);
    setAdminAllReports((prev) => [createdReport, ...prev]);
    void logHistory({
      ownerUid: activeRoute.ownerUid,
      action: 'checked in at stop',
      entityType: 'checkin',
      entityId: createdReport.id,
      entityLabel: currentTarget.label,
      details: submission.outcome,
    });

    if (submission.outcome === 'moved' || submission.accessTag === 'moved') {
      showToast('Check-in saved. Moved Address Alert added to Reports!');
    } else {
      showToast(`Checked in at ${currentTarget.label}.`);
    }

    if (advanceToNext) {
      const currentIdx = nextStops.findIndex((s) => s.id === currentTarget.id);
      const nextUnchecked =
        nextStops.slice(currentIdx + 1).find((s) => !s.checkedIn) ??
        nextStops.find((s) => !s.checkedIn && s.id !== currentTarget.id) ??
        null;
      setCheckInTargetStop(nextUnchecked);
    } else {
      setCheckInTargetStop(null);
    }
  }

  // --- Handlers: Contacts & Multi-Assign (Multiple Lists + Multiple Routes across different projects) ---

  async function handleCreateContactList(name: string, description: string) {
    if (!user) return;
    const created = await createContactList(activeOwnerUid, name, description);
    setContactLists((prev) => [created, ...prev]);
    void logHistory({
      action: 'created contact list',
      entityType: 'list',
      entityId: created.id,
      entityLabel: created.name,
    });
    showToast(`Created contact list "${created.name}".`);
  }

  async function handleUpdateContactList(
    listId: string,
    updates: { name: string; description?: string }
  ) {
    await updateContactList(listId, updates);
    setContactLists((prev) =>
      prev.map((l) => (l.id === listId ? { ...l, ...updates } : l))
    );
    void logHistory({
      action: 'edited contact list',
      entityType: 'list',
      entityId: listId,
      entityLabel: updates.name,
    });
    showToast(`Updated contact list "${updates.name}".`);
  }

  async function handleDeleteContactList(list: ContactList, addressIdsInList: string[]) {
    await deleteContactListWithAddresses(list.id, addressIdsInList);
    setContactLists((prev) => prev.filter((l) => l.id !== list.id));
    setSavedAddresses((prev) => prev.filter((a) => a.listId !== list.id));
    void logHistory({
      action: 'deleted contact list',
      entityType: 'list',
      entityId: list.id,
      entityLabel: list.name,
      details: `Removed ${addressIdsInList.length} contacts`,
    });
    showToast(`Deleted list "${list.name}".`);
  }

  async function handleAddSingleContact(
    listId: string,
    payload: SelectedAddressPayload & {
      contactName?: string;
      phone?: string;
      notes?: string;
      customFieldValues?: Record<string, string>;
    }
  ) {
    if (!user) return;
    const { added, skippedDuplicates } = await addSavedAddressesBatch(
      activeOwnerUid,
      listId,
      [
        {
          label: payload.label,
          formattedAddress: payload.formattedAddress,
          lat: payload.lat,
          lng: payload.lng,
          placeId: payload.placeId,
          contactName: payload.contactName,
          phone: payload.phone,
          notes: payload.notes,
          customFieldValues: payload.customFieldValues,
        },
      ],
      savedAddresses
    );
    if (added.length > 0) {
      setSavedAddresses((prev) => [...added, ...prev]);
      void logHistory({
        action: 'added contact',
        entityType: 'contact',
        entityId: added[0].id,
        entityLabel: added[0].label,
      });
      showToast(`Added "${added[0].label}" to directory.`);
    } else if (skippedDuplicates > 0) {
      showToast('This address is already in the selected list.', 'error');
    }
  }

  async function handleBulkImportContacts(
    listId: string,
    items: Array<{
      label: string;
      formattedAddress: string;
      lat: number;
      lng: number;
      placeId?: string;
      contactName?: string;
      phone?: string;
      notes?: string;
    }>
  ) {
    if (!user) return;
    const { added, skippedDuplicates } = await addSavedAddressesBatch(
      activeOwnerUid,
      listId,
      items,
      savedAddresses
    );
    if (added.length > 0) {
      setSavedAddresses((prev) => [...added, ...prev]);
      void logHistory({
        action: `imported ${added.length} contacts`,
        entityType: 'contact',
        entityLabel: `${added.length} contacts`,
      });
    }
    showToast(
      `Imported ${added.length} contacts${skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicates skipped)` : ''}.`
    );
  }

  async function handleLoadAshlandSample() {
    if (!user) return;
    const existingList = contactLists.find((l) => l.name === ASHLAND_SAMPLE_LIST_NAME);
    const targetList =
      existingList ??
      (await createContactList(
        activeOwnerUid,
        ASHLAND_SAMPLE_LIST_NAME,
        '500 sample residential addresses across Ashland, OR 97520'
      ));
    if (!existingList) {
      setContactLists((prev) => [targetList, ...prev]);
    }
    const sampleItems = generateAshlandSampleAddresses();
    const { added, skippedDuplicates } = await addSavedAddressesBatch(
      activeOwnerUid,
      targetList.id,
      sampleItems,
      savedAddresses
    );
    if (added.length > 0) {
      setSavedAddresses((prev) => [...added, ...prev]);
      void logHistory({
        action: `loaded ${added.length} Ashland sample addresses`,
        entityType: 'contact',
        entityLabel: ASHLAND_SAMPLE_LIST_NAME,
      });
    }
    showToast(
      `Loaded ${added.length} Ashland, OR addresses into "${ASHLAND_SAMPLE_LIST_NAME}"${
        skippedDuplicates > 0 ? ` (${skippedDuplicates} already existed)` : ''
      }.`
    );
  }

  async function handleAssignContactsToListsAndProjects(
    items: SavedAddress[],
    targetListIds: string[],
    targetProjectIds: string[]
  ) {
    if (!user || items.length === 0) return;

    let totalAddedToLists = 0;
    let totalAddedToProjects = 0;

    // 1. Copy to selected contact lists (preserving Mezuzah / Tefillin / Dietary traits)
    let workingAddresses = [...savedAddresses];
    const newlyCreatedAddresses: SavedAddress[] = [];
    for (const listId of targetListIds) {
      const { added } = await addSavedAddressesBatch(
        activeOwnerUid,
        listId,
        items.map((c) => ({
          label: c.label,
          formattedAddress: c.formattedAddress,
          lat: c.lat,
          lng: c.lng,
          placeId: c.placeId,
          contactName: c.contactName,
          phone: c.phone,
          notes: c.notes,
          customFieldValues: c.customFieldValues,
        })),
        workingAddresses
      );
      if (added.length > 0) {
        totalAddedToLists += added.length;
        workingAddresses = [...added, ...workingAddresses];
        newlyCreatedAddresses.push(...added);
      }
    }
    if (newlyCreatedAddresses.length > 0) {
      setSavedAddresses((prev) => [...newlyCreatedAddresses, ...prev]);
    }

    // 2. Add to selected Projects' contact lists
    const itemIds = items.map((c) => c.id);
    const updatedProjectMap: Record<string, string[]> = {};
    for (const pid of targetProjectIds) {
      const proj = projects.find((p) => p.id === pid);
      if (!proj) continue;
      const existing = proj.contactIds || [];
      const merged = Array.from(new Set([...existing, ...itemIds]));
      const addedHere = merged.length - existing.length;
      if (addedHere > 0) {
        const saved = await updateProjectContacts(pid, merged);
        updatedProjectMap[pid] = saved;
        totalAddedToProjects += addedHere;
      }
    }
    if (Object.keys(updatedProjectMap).length > 0) {
      setProjects((prev) =>
        prev.map((p) => (updatedProjectMap[p.id] ? { ...p, contactIds: updatedProjectMap[p.id] } : p))
      );
      setAdminAllProjects((prev) =>
        prev.map((p) => (updatedProjectMap[p.id] ? { ...p, contactIds: updatedProjectMap[p.id] } : p))
      );
    }

    const summaryParts: string[] = [];
    if (targetProjectIds.length > 0) {
      summaryParts.push(
        `${totalAddedToProjects} added to ${targetProjectIds.length} project${targetProjectIds.length === 1 ? '' : 's'}`
      );
    }
    if (targetListIds.length > 0) {
      summaryParts.push(
        `${totalAddedToLists} copied to ${targetListIds.length} list${targetListIds.length === 1 ? '' : 's'}`
      );
    }
    showToast(summaryParts.join(' · ') || 'Selected contacts are already assigned.');
  }

  async function handleUpdateAddressDetails(
    addressId: string,
    updates: {
      label?: string;
      contactName?: string;
      phone?: string;
      formattedAddress?: string;
      accessTag: AccessDetailTag;
      gateCode?: string;
      notes?: string;
      customFieldValues?: Record<string, string>;
    }
  ) {
    await updateAddressAccessDetails(addressId, updates);
    setSavedAddresses((prev) =>
      prev.map((a) => (a.id === addressId ? { ...a, ...updates } : a))
    );
    void logHistory({
      action: 'edited contact',
      entityType: 'contact',
      entityId: addressId,
      entityLabel:
        updates.label || savedAddresses.find((a) => a.id === addressId)?.label || addressId,
    });
    showToast('Updated contact details.');
  }

  async function handleToggleContactMitzvah(addr: SavedAddress, key: 'Mezuzah' | 'Tefillin') {
    const nextCustom = withToggledMitzvahTrait(addr.customFieldValues, key);
    setSavedAddresses((prev) =>
      prev.map((a) => (a.id === addr.id ? { ...a, customFieldValues: nextCustom } : a))
    );
    try {
      await updateAddressAccessDetails(addr.id, {
        accessTag: addr.accessTag || 'none',
        gateCode: addr.gateCode || '',
        customFieldValues: nextCustom,
      });
    } catch (err) {
      console.error(`Failed toggling ${key}:`, err);
      setSavedAddresses((prev) =>
        prev.map((a) => (a.id === addr.id ? { ...a, customFieldValues: addr.customFieldValues } : a))
      );
      showToast(`Could not save ${key} status.`, 'error');
    }
  }

  async function handleToggleContactDietary(addr: SavedAddress, option: DietaryOption) {
    const nextCustom = withToggledDietaryTrait(addr.customFieldValues, option);
    setSavedAddresses((prev) =>
      prev.map((a) => (a.id === addr.id ? { ...a, customFieldValues: nextCustom } : a))
    );
    try {
      await updateAddressAccessDetails(addr.id, {
        accessTag: addr.accessTag || 'none',
        gateCode: addr.gateCode || '',
        customFieldValues: nextCustom,
      });
    } catch (err) {
      console.error(`Failed toggling dietary option ${option}:`, err);
      setSavedAddresses((prev) =>
        prev.map((a) => (a.id === addr.id ? { ...a, customFieldValues: addr.customFieldValues } : a))
      );
      showToast(`Could not save ${option} preference.`, 'error');
    }
  }

  async function handleDeleteAddress(addressId: string) {
    const target = savedAddresses.find((a) => a.id === addressId);
    await deleteSavedAddress(addressId);
    setSavedAddresses((prev) => prev.filter((a) => a.id !== addressId));
    void logHistory({
      action: 'deleted contact',
      entityType: 'contact',
      entityId: addressId,
      entityLabel: target?.label || addressId,
    });
    showToast('Deleted contact.');
  }

  async function handleDeleteAddressesBatch(addressIds: string[]) {
    if (addressIds.length === 0) return;
    await deleteSavedAddressesBatch(addressIds);
    const idSet = new Set(addressIds);
    setSavedAddresses((prev) => prev.filter((a) => !idSet.has(a.id)));
    void logHistory({
      action: 'bulk deleted contacts',
      entityType: 'contact',
      entityLabel: `${addressIds.length} contacts`,
    });
    showToast(`Deleted ${addressIds.length} contacts.`);
  }

  // --- Handlers: Volunteers & Reports ---

  async function handleCreateVolunteer(payload: {
    name: string;
    email: string;
    phone: string;
    vehicleType: VehicleType;
  }) {
    if (!user) return;
    const limits = getPlanLimits(
      effectiveProfile?.plan,
      effectiveProfile?.compedAccess,
      effectiveProfile ?? undefined,
      workspaceSettings.planOverrides
    );
    if (
      !isAdmin &&
      !effectiveProfile?.compedAccess &&
      limits.maxVolunteersNum !== null &&
      volunteers.length >= limits.maxVolunteersNum
    ) {
      showToast(
        `Your plan allows up to ${limits.maxVolunteersNum} volunteers. Upgrade under Settings -> Plans & Payment.`,
        'error'
      );
      setActiveTab('settings_plans');
      return;
    }
    const created = await createVolunteer({ ownerUid: activeOwnerUid, ...payload });
    setVolunteers((prev) => [created, ...prev]);
    setAdminAllVolunteers((prev) => [created, ...prev]);
    void logHistory({
      action: 'added volunteer',
      entityType: 'volunteer',
      entityId: created.id,
      entityLabel: created.name,
      details: created.email,
    });
    showToast(`Added volunteer ${created.name}.`);
  }

  async function handleUpdateVolunteer(
    volunteerId: string,
    updates: {
      name: string;
      email: string;
      phone?: string;
      vehicleType: VehicleType;
      active: boolean;
    }
  ) {
    await updateVolunteerDetails(volunteerId, updates);
    setVolunteers((prev) =>
      prev.map((v) => (v.id === volunteerId ? { ...v, ...updates } : v))
    );
    setAdminAllVolunteers((prev) =>
      prev.map((v) => (v.id === volunteerId ? { ...v, ...updates } : v))
    );
    void logHistory({
      action: 'edited volunteer',
      entityType: 'volunteer',
      entityId: volunteerId,
      entityLabel: updates.name,
    });
    showToast(`Updated volunteer ${updates.name}.`);
  }

  async function handleToggleVolunteerActive(volunteerId: string, active: boolean) {
    await toggleVolunteerActive(volunteerId, active);
    setVolunteers((prev) => prev.map((v) => (v.id === volunteerId ? { ...v, active } : v)));
    setAdminAllVolunteers((prev) =>
      prev.map((v) => (v.id === volunteerId ? { ...v, active } : v))
    );
  }

  async function handleDeleteVolunteer(volunteerId: string) {
    const target =
      volunteers.find((v) => v.id === volunteerId) ||
      adminAllVolunteers.find((v) => v.id === volunteerId);
    await deleteVolunteer(volunteerId);
    setVolunteers((prev) => prev.filter((v) => v.id !== volunteerId));
    setAdminAllVolunteers((prev) => prev.filter((v) => v.id !== volunteerId));
    void logHistory({
      ownerUid: target?.ownerUid,
      action: 'deleted volunteer',
      entityType: 'volunteer',
      entityId: volunteerId,
      entityLabel: target?.name || volunteerId,
    });
    showToast(`Removed volunteer "${target?.name || volunteerId}".`);
  }

  async function handleUpdateCheckInReport(
    checkinId: string,
    updates: {
      outcome?: CheckInOutcome;
      personStatus?: string;
      accessTag?: AccessDetailTag;
      gateCode?: string;
      note?: string;
    }
  ) {
    await updateCheckInReportAdmin(checkinId, updates);
    setReports((prev) =>
      prev.map((r) => (r.id === checkinId ? { ...r, ...updates } : r))
    );
    setAdminAllReports((prev) =>
      prev.map((r) => (r.id === checkinId ? { ...r, ...updates } : r))
    );
    void logHistory({
      action: 'edited check-in report',
      entityType: 'checkin',
      entityId: checkinId,
      entityLabel: reports.find((r) => r.id === checkinId)?.stopLabel || checkinId,
    });
    showToast('Updated check-in report.');
  }

  async function handleDeleteCheckInReport(checkinId: string) {
    const target =
      reports.find((r) => r.id === checkinId) ||
      adminAllReports.find((r) => r.id === checkinId);
    await deleteCheckInReportAdmin(checkinId);
    setReports((prev) => prev.filter((r) => r.id !== checkinId));
    setAdminAllReports((prev) => prev.filter((r) => r.id !== checkinId));
    void logHistory({
      ownerUid: target?.ownerUid,
      action: 'deleted check-in report',
      entityType: 'checkin',
      entityId: checkinId,
      entityLabel: target?.stopLabel || checkinId,
    });
    showToast('Deleted check-in report.');
  }

  async function handleDeleteActivityLog(logId: string) {
    await deleteActivityLog(logId);
    setActivityLogs((prev) => prev.filter((l) => l.id !== logId));
    showToast('Deleted history log entry.');
  }

  // --- Handlers: Shliach Plans, Promo & Admin ---

  async function handleSavePricingDefaults(updates: PricingDefaultsUpdatePayload) {
    if (!user) return;
    await updateUserPricingDefaults(activeOwnerUid, updates);
    if (impersonatedUser) {
      setImpersonatedUser((prev) => (prev ? { ...prev, ...updates } : prev));
      setAllUsers((prev) =>
        prev.map((u) => (u.uid === activeOwnerUid ? { ...u, ...updates } : u))
      );
    } else {
      setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
    }
    const isCancel = updates.subscriptionStatus === 'canceled';
    const isPaidSub = updates.subscriptionStatus === 'active' && (updates.subscriptionMonthlyCents ?? 0) > 0;
    void logHistory({
      action: isCancel
        ? 'canceled subscription'
        : isPaidSub
        ? 'completed subscription payment'
        : 'updated plan',
      entityType: 'account',
      entityId: activeOwnerUid,
      entityLabel: effectiveProfile?.displayName || effectiveProfile?.email || 'Account',
      details: isCancel
        ? 'Downgraded to Starters plan'
        : `Plan: ${updates.plan}${
            updates.subscriptionMonthlyCents
              ? ` ($${(updates.subscriptionMonthlyCents / 100).toFixed(2)}/${
                  updates.billingCycle === 'annual' ? 'yr' : 'mo'
                })`
              : ''
          }`,
    });
    showToast(
      isCancel
        ? 'Subscription canceled. Account moved to Starters plan.'
        : isPaidSub
        ? 'Payment completed! Subscription is now active.'
        : 'Updated subscription plan.'
    );
  }

  async function handleValidatePromoCode(
    promo: PromoCode,
    scope: 'plans' | 'route_charges',
    subtotalCents: number
  ): Promise<string | null> {
    if (!user) return 'Please sign in first.';
    return validatePromoForUser({ promo, uid: user.uid, scope, subtotalCents });
  }

  async function handleRedeemPromoCode(promo: PromoCode) {
    if (!user) return;
    await incrementPromoRedemption(promo, user.uid);
    setPromoCodes((prev) =>
      prev.map((p) =>
        p.id === promo.id ? { ...p, redemptionCount: p.redemptionCount + 1 } : p
      )
    );
    void logHistory({
      action: 'redeemed promo code',
      entityType: 'promo',
      entityId: promo.id,
      entityLabel: promo.code,
    });
  }

  async function handleDeleteChargeAdmin(chargeId: string) {
    await deleteBillingCharge(chargeId);
    setAdminAllCharges((prev) => prev.filter((c) => c.id !== chargeId));
    showToast('Deleted legacy charge record.');
  }

  async function handleSaveWorkspaceSettings(
    updates: Omit<WorkspaceSettings, 'updatedByUid' | 'updatedAt'>
  ) {
    if (!user) return;
    const saved = await saveWorkspaceSettings(user.uid, updates);
    setWorkspaceSettings(saved);
    void logHistory({
      action: 'saved global settings',
      entityType: 'settings',
      entityLabel: saved.announcementEnabled
        ? `Announcement: ${saved.announcementText?.slice(0, 60)}`
        : 'Workspace Settings',
    });
    showToast('Global settings saved.');
  }

  async function handleAdminUpdateUser(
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
  ) {
    if (!user) return;
    await adminUpdateUserAccount(targetUid, user.uid, updates);
    setAllUsers((prev) =>
      prev.map((u) => (u.uid === targetUid ? { ...u, ...updates } : u))
    );
    if (targetUid === user.uid) {
      setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
    }
    void logHistory({
      ownerUid: targetUid,
      action: 'edited user account',
      entityType: 'account',
      entityId: targetUid,
      entityLabel:
        updates.displayName || allUsers.find((u) => u.uid === targetUid)?.email || targetUid,
      details: `Role: ${updates.role}, Plan: ${updates.plan}`,
    });
    showToast('Updated user account.');
  }

  async function handleAdminDeleteUser(targetUid: string) {
    if (!user || targetUid === user.uid) return;
    const target = allUsers.find((u) => u.uid === targetUid);
    await adminDeleteUserAccount(targetUid);
    setAllUsers((prev) => prev.filter((u) => u.uid !== targetUid));
    setActiveSessions((prev) => prev.filter((s) => s.uid !== targetUid));
    void logHistory({
      ownerUid: targetUid,
      action: 'deleted user account',
      entityType: 'account',
      entityId: targetUid,
      entityLabel: target?.email || targetUid,
    });
    showToast(`Deleted user account ${target?.email || targetUid}.`);
  }

  async function handleResetUserSession(targetUid: string) {
    await clearActiveUserSession(targetUid);
    setActiveSessions((prev) => prev.filter((s) => s.uid !== targetUid));
    const target = allUsers.find((u) => u.uid === targetUid);
    void logHistory({
      ownerUid: targetUid,
      action: 'reset active session',
      entityType: 'account',
      entityId: targetUid,
      entityLabel: target?.email || targetUid,
    });
    showToast(`Reset active session for ${target?.email || targetUid}.`);
  }

  async function handleCreatePromoCode(payload: {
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
  }) {
    if (!user) return;
    const created = await createPromoCode({ ownerUid: user.uid, ...payload });
    setPromoCodes((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    void logHistory({
      action: 'created promo code',
      entityType: 'promo',
      entityId: created.id,
      entityLabel: created.code,
    });
    showToast(`Created promo code ${created.code}.`);
  }

  async function handleTogglePromoActive(codeId: string, active: boolean) {
    await togglePromoCodeActive(codeId, active);
    setPromoCodes((prev) => prev.map((p) => (p.id === codeId ? { ...p, active } : p)));
  }

  async function handleDeletePromoCode(codeId: string) {
    await deletePromoCode(codeId);
    setPromoCodes((prev) => prev.filter((p) => p.id !== codeId));
    void logHistory({
      action: 'deleted promo code',
      entityType: 'promo',
      entityId: codeId,
      entityLabel: codeId,
    });
    showToast(`Deleted promo code ${codeId}.`);
  }

  async function handleDeleteCustomProjectType(templateId: string) {
    await deleteCustomProjectType(templateId);
    setCustomProjectTypes((prev) => prev.filter((t) => t.id !== templateId));
    showToast('Deleted custom project template.');
  }

  // --- Computed UI values ---

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const brandTitle =
    workspaceSettings.textOverrides?.brand_title ||
    workspaceSettings.brandTitle ||
    'Mivtzah Route';
  const livePlanLimits = useMemo(
    () =>
      getPlanLimits(
        effectiveProfile?.plan,
        effectiveProfile?.compedAccess,
        effectiveProfile ?? undefined,
        workspaceSettings.planOverrides
      ),
    [effectiveProfile, workspaceSettings.planOverrides]
  );
  const highestRouteStops = useMemo(
    () => routes.reduce((m, r) => Math.max(m, r.stopsCount), 0),
    [routes]
  );
  const resolvedTiersForBadge = useMemo(
    () =>
      getResolvedPricingTiers(
        workspaceSettings.planOverrides,
        workspaceSettings.priceOverrides
      ),
    [workspaceSettings.planOverrides, workspaceSettings.priceOverrides]
  );
  const planBadgeLabel = `${(
    resolvedTiersForBadge.find((t) => t.id === (effectiveProfile?.plan ?? 'starter')) ??
    resolvedTiersForBadge[0]
  ).name} Plan`;

  const announcementToneClasses =
    workspaceSettings.announcementTone === 'success'
      ? 'bg-emerald-700 text-white border-emerald-800'
      : workspaceSettings.announcementTone === 'warning'
      ? 'bg-amber-400 text-slate-950 border-amber-500'
      : 'bg-[#005147] text-white border-[#003D35]';

  const hasNextUncheckedStop = useMemo(() => {
    if (!checkInTargetStop) return false;
    return stops.some((s) => !s.checkedIn && s.id !== checkInTargetStop.id);
  }, [checkInTargetStop, stops]);

  const currentEditablePageTitle = useMemo(() => {
    if (canUseEditMode && editMode && adminLandingPreview) return 'Landing & Sign-In';
    if (isVolunteerMode) return 'Volunteer Portal';
    switch (activeTab) {
      case 'projects':
        return 'Projects';
      case 'routes':
        return 'Route Planner';
      case 'drive':
        return 'Do Route';
      case 'contacts':
        return 'Contacts Directory';
      case 'reports':
        return 'Volunteers & Reports';
      case 'history':
        return 'History';
      case 'settings_account':
        return 'Account & Settings';
      case 'settings_plans':
        return 'Plans & Pricing';
      case 'admin':
        return 'Admin';
      default:
        return 'Workspace';
    }
  }, [canUseEditMode, editMode, adminLandingPreview, isVolunteerMode, activeTab]);

  const mainMenuItems: Array<{
    id: NavTab;
    label: string;
    textKey: string;
    icon: typeof FolderKanban;
  }> = [
    { id: 'projects', label: 'Projects', textKey: 'nav_projects', icon: FolderKanban },
    { id: 'drive', label: 'Do Route', textKey: 'nav_drive', icon: Play },
    { id: 'contacts', label: 'Contacts', textKey: 'nav_contacts', icon: MapPin },
    { id: 'reports', label: 'Volunteers & Reports', textKey: 'nav_reports', icon: Users },
    { id: 'history', label: 'History', textKey: 'nav_history', icon: History },
    ...(isAdminView
      ? [{ id: 'admin' as NavTab, label: 'Admin', textKey: 'nav_admin', icon: Shield }]
      : []),
  ];

  const renderSidebarContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col justify-between bg-[#005147] text-white select-none">
      {/* Top Brand + Main Menu */}
      <div className="p-3.5 space-y-5 overflow-y-auto">
        <button
          type="button"
          onClick={() => {
            setActiveTab('projects');
            onNavigate?.();
          }}
          className="flex w-full items-center gap-2.5 px-1.5 py-1 text-left cursor-pointer"
        >
          <MivtzahBrandMark size="sm" />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold tracking-tight text-white truncate">
              <EditableText
                textKey="brand_title"
                defaultText={workspaceSettings.brandTitle || 'Mivtzah Route'}
              />
            </p>
            <p className="text-[11px] text-teal-200/80 truncate">{planBadgeLabel}</p>
          </div>
        </button>

        <div>
          <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-teal-200/60">
            <EditableText textKey="sidebar_main_menu" defaultText="Main Menu" />
          </p>
          <nav aria-label="Workspace navigation" className="space-y-0.5">
            {mainMenuItems.map((item) => {
              const Icon = item.icon;
              const active =
                activeTab === item.id || (item.id === 'projects' && activeTab === 'routes');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    onNavigate?.();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0A6A5E] text-white font-semibold'
                      : 'text-teal-100/85 hover:bg-[#085E53] hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    <EditableText textKey={item.textKey} defaultText={item.label} />
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom Usage Quotas + Increase Limits + Settings & Payment (Left Side!) */}
      <div className="p-3.5 space-y-4 border-t border-teal-800/70">
        {/* Live Usage Meters */}
        <div className="space-y-2 px-1 text-[11px] text-teal-100/85">
          <div className="flex items-center justify-between">
            <span className="truncate">
              <EditableText textKey="sidebar_quota_projects" defaultText="Projects" />
            </span>
            <span className="font-mono text-teal-50 tabular-nums">
              {projects.length} of {livePlanLimits.maxProjectsNum ?? '∞'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="truncate">
              <EditableText textKey="sidebar_quota_volunteers" defaultText="Volunteers" />
            </span>
            <span className="font-mono text-teal-50 tabular-nums">
              {volunteers.length} of {livePlanLimits.maxVolunteersNum ?? '∞'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="truncate">
              <EditableText textKey="sidebar_quota_max_stops" defaultText="Max Stops" />
            </span>
            <span className="font-mono text-teal-50 tabular-nums">
              {highestRouteStops} of {livePlanLimits.maxStopsPerRouteNum ?? '∞'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab('settings_plans');
              onNavigate?.();
            }}
            className="mt-2 min-h-[34px] w-full rounded-full border border-teal-300/45 bg-transparent px-3 py-1.5 text-xs font-medium text-teal-50 hover:bg-[#0A6A5E] transition-colors cursor-pointer"
          >
            <EditableText textKey="sidebar_upgrade_btn" defaultText="Upgrade Now" />
          </button>
        </div>

        {/* SETTINGS Section on Left Side (Settings/Account + Plans & Payment) */}
        <div className="space-y-0.5 pt-1 border-t border-teal-800/60">
          <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-teal-200/60">
            <EditableText textKey="sidebar_settings_heading" defaultText="Settings" />
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveTab('settings_account');
              onNavigate?.();
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'settings_account'
                ? 'bg-[#0A6A5E] text-white font-semibold'
                : 'text-teal-100/85 hover:bg-[#085E53] hover:text-white'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            <EditableText textKey="nav_account" defaultText="Account & Settings" />
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('settings_plans');
              onNavigate?.();
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'settings_plans'
                ? 'bg-[#0A6A5E] text-white font-semibold'
                : 'text-teal-100/85 hover:bg-[#085E53] hover:text-white'
            }`}
          >
            <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
            <EditableText textKey="nav_plans" defaultText="Plans & Payment" />
          </button>

          <button
            type="button"
            onClick={() => {
              setAiDrawerOpen((prev) => !prev);
              onNavigate?.();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-teal-100/85 hover:bg-[#085E53] hover:text-white transition-colors cursor-pointer"
          >
            <Bot className="h-4 w-4 shrink-0" aria-hidden="true" />
            <EditableText textKey="nav_ai_help" defaultText="AI Help" />
          </button>
        </div>

        {/* Admin Role Preview Switcher + Edit Mode (accessible on all role views for Admin!) */}
        {canUseEditMode && (
          <div className="rounded-lg bg-[#003E36] p-2 space-y-2 border border-teal-800/70">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-teal-200/80">
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3 w-3" aria-hidden="true" />
                Preview Role
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(['admin', 'shliach', 'volunteer'] as UserRole[]).map((roleOpt) => (
                <button
                  key={roleOpt}
                  type="button"
                  onClick={() => {
                    setAdminLandingPreview(false);
                    setAdminViewAs(roleOpt);
                    onNavigate?.();
                  }}
                  className={`rounded px-1.5 py-1 text-[10px] font-semibold capitalize cursor-pointer ${
                    !adminLandingPreview && adminViewAs === roleOpt
                      ? 'bg-[#0D7A6B] text-white'
                      : 'text-teal-200 hover:bg-[#085E53]'
                  }`}
                >
                  {roleOpt}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setEditMode((prev) => {
                  const next = !prev;
                  if (!next) setAdminLandingPreview(false);
                  return next;
                });
              }}
              className={`w-full inline-flex items-center justify-center gap-1.5 rounded px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                editMode
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[#0A6A5E] text-white hover:bg-[#0D7A6B]'
              }`}
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              <span>{editMode ? 'Exit Edit Mode' : 'Admin Edit Mode'}</span>
            </button>
          </div>
        )}

        {/* User Info + Sign Out */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-teal-800/60">
          <div className="flex items-center gap-2 min-w-0">
            <UserIcon className="h-4 w-4 text-teal-200 shrink-0" aria-hidden="true" />
            <p className="text-[11px] font-medium text-teal-50 truncate">
              {effectiveProfile?.displayName || user?.displayName || user?.email}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            aria-label="Sign out"
            title="Sign out"
            className="rounded p-1.5 text-teal-200 hover:bg-[#0A6A5E] hover:text-white cursor-pointer shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <ErrorBoundary>
      <APIProvider apiKey={apiKey} libraries={['places', 'routes']}>
        <AdminEditProvider value={adminEditContextValue}>
          <div className="min-h-screen bg-[#F7F9FC] text-slate-900 flex flex-col">
            {/* Global Top Announcement Banner */}
            {workspaceSettings.announcementEnabled &&
              workspaceSettings.announcementText?.trim() &&
              !dismissedAnnouncement && (
                <div
                  role="region"
                  aria-label="Workspace announcement"
                  className={`border-b px-4 py-2 text-xs font-medium flex items-center justify-between gap-3 ${announcementToneClasses}`}
                >
                  <div className="mx-auto flex max-w-[1440px] flex-1 items-center justify-center gap-2 text-center">
                    <Megaphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{workspaceSettings.announcementText}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissedAnnouncement(true)}
                    aria-label="Dismiss announcement"
                    className="rounded p-1 hover:bg-black/10 cursor-pointer shrink-0"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

            {/* Admin Account Impersonation Banner */}
            {isAdmin && impersonatedUser && (
              <div className="border-b border-indigo-700 bg-indigo-900 px-4 py-2 text-xs text-white flex flex-wrap items-center justify-between gap-2 z-50">
                <div className="flex items-center gap-2 font-semibold">
                  <Shield className="h-3.5 w-3.5 text-indigo-200 shrink-0" aria-hidden="true" />
                  <span>
                    Logged into {impersonatedUser.displayName} ({impersonatedUser.email}) ·{' '}
                    <span className="capitalize">{impersonatedUser.role}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleExitImpersonation()}
                  className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-50 cursor-pointer"
                >
                  Return to Admin
                </button>
              </div>
            )}

            {/* Admin Role Preview Banner (shown whenever Admin previews Shliach or Volunteer on desktop or mobile!) */}
            {isAdmin && !impersonatedUser && adminViewAs !== 'admin' && (
              <div className="border-b border-amber-300 bg-amber-100 px-4 py-1.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 z-40">
                <div className="flex items-center gap-2 font-semibold">
                  <Eye className="h-3.5 w-3.5 text-amber-800" aria-hidden="true" />
                  <span>Previewing as {adminViewAs === 'volunteer' ? 'Volunteer' : 'Shliach'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['admin', 'shliach', 'volunteer'] as UserRole[]).map((roleOpt) => (
                    <button
                      key={roleOpt}
                      type="button"
                      onClick={() => setAdminViewAs(roleOpt)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize cursor-pointer ${
                        adminViewAs === roleOpt
                          ? 'bg-slate-900 text-white'
                          : 'border border-amber-400 bg-white text-amber-950 hover:bg-amber-50'
                      }`}
                    >
                      {roleOpt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Admin Edit Mode Indicator Bar + Cross-Page Jump + Page Fields Drawer */}
            {canUseEditMode && editMode && (
              <div className="sticky top-0 z-50 border-b border-amber-300 bg-amber-100 px-4 py-2 text-xs text-amber-950 space-y-2 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <Pencil className="h-3.5 w-3.5 text-amber-800 shrink-0" aria-hidden="true" />
                    <span>
                      Admin Edit Mode — Click any dashed text or dollar price on{' '}
                      <span className="underline">{currentEditablePageTitle}</span> to edit live.
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFieldsDrawerOpen(true)}
                      className="rounded-full bg-[#005147] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0A6A5E] cursor-pointer"
                    >
                      Edit All Texts &amp; Prices on Page
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditMode(false);
                        setAdminLandingPreview(false);
                        setFieldsDrawerOpen(false);
                      }}
                      className="rounded-full border border-amber-400 bg-white px-3 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-50 cursor-pointer"
                    >
                      Done Editing
                    </button>
                  </div>
                </div>

                {/* Quick Jump across every page in the app */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-amber-900 mr-1">Edit Page:</span>
                  <button
                    type="button"
                    onClick={() => setAdminLandingPreview(true)}
                    className={`rounded-full px-2.5 py-0.5 font-semibold cursor-pointer ${
                      adminLandingPreview
                        ? 'bg-slate-900 text-white'
                        : 'border border-amber-300 bg-white text-amber-950 hover:bg-amber-50'
                    }`}
                  >
                    Landing &amp; Sign-In
                  </button>
                  {(
                    [
                      { label: 'Projects', tab: 'projects' as NavTab },
                      { label: 'Route Planner', tab: 'routes' as NavTab },
                      { label: 'Do Route', tab: 'drive' as NavTab },
                      { label: 'Contacts', tab: 'contacts' as NavTab },
                      { label: 'Volunteers & Reports', tab: 'reports' as NavTab },
                      { label: 'History', tab: 'history' as NavTab },
                      { label: 'Account', tab: 'settings_account' as NavTab },
                      { label: 'Plans & Pricing', tab: 'settings_plans' as NavTab },
                      { label: 'Admin', tab: 'admin' as NavTab },
                    ] as const
                  ).map((item) => {
                    const active =
                      !adminLandingPreview && !isVolunteerMode && activeTab === item.tab;
                    return (
                      <button
                        key={item.tab}
                        type="button"
                        onClick={() => {
                          setAdminLandingPreview(false);
                          if (adminViewAs === 'volunteer' || item.tab === 'admin') {
                            setAdminViewAs('admin');
                          }
                          setActiveTab(item.tab);
                        }}
                        className={`rounded-full px-2.5 py-0.5 font-semibold cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white'
                            : 'border border-amber-300 bg-white text-amber-950 hover:bg-amber-50'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setAdminLandingPreview(false);
                      setAdminViewAs('volunteer');
                    }}
                    className={`rounded-full px-2.5 py-0.5 font-semibold cursor-pointer ${
                      !adminLandingPreview && isVolunteerMode
                        ? 'bg-slate-900 text-white'
                        : 'border border-amber-300 bg-white text-amber-950 hover:bg-amber-50'
                    }`}
                  >
                    Volunteer Portal
                  </button>
                </div>
              </div>
            )}

            {/* Mandatory Maps Quota Banner */}
            {quotaBannerVisible && (
              <div className="sticky top-0 z-50 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                  <span>
                    Google Maps demo quota exceeded — add your own billing-enabled key or inspect quota guidance at{' '}
                    <a
                      href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold underline hover:text-amber-900"
                    >
                      Google Maps AI Studio Quota Guide
                    </a>
                    .
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setQuotaBannerVisible(false)}
                  aria-label="Dismiss quota warning"
                  className="rounded p-1 hover:bg-amber-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Signed Out View OR Admin Landing & Sign-In Preview */}
            {!authReady ? (
              <div className="flex flex-1 items-center justify-center p-8 text-sm text-slate-500">
                Loading {brandTitle}...
              </div>
            ) : !user || (canUseEditMode && editMode && adminLandingPreview) ? (
              <div className="flex flex-1 flex-col lg:grid lg:grid-cols-12 min-h-screen">
                {/* Left Brand Panel — matches workspace deep forest-teal (#005147) sidebar */}
                <aside className="bg-[#005147] text-white lg:col-span-5 xl:col-span-5 flex flex-col justify-between px-7 py-10 sm:px-12 sm:py-14">
                  <div className="flex items-center gap-3">
                    <MivtzahBrandMark size="md" />
                    <span className="font-display text-lg font-bold tracking-tight text-white">
                      <EditableText
                        textKey="brand_title"
                        defaultText={workspaceSettings.brandTitle || 'Mivtzah Route'}
                      />
                    </span>
                  </div>

                  <div className="my-10 lg:my-0 space-y-6 max-w-md">
                    <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
                      <EditableText
                        textKey="hero_headline"
                        multiline
                        defaultText="Fast outreach routes. Zero duplicate visits."
                      />
                    </h1>
                    <p className="text-sm sm:text-base text-teal-100/85 leading-relaxed">
                      <EditableText
                        textKey="hero_subheadline"
                        multiline
                        defaultText="Plan routes, dispatch volunteers, and track every visit with built-in turn-by-turn directions."
                      />
                    </p>

                    <div className="pt-4 border-t border-teal-800/80 divide-y divide-teal-800/70 text-xs sm:text-sm text-teal-50/90">
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="font-medium text-white">
                          <EditableText
                            textKey="hero_feat_1_title"
                            defaultText="No-doubles lock per project"
                          />
                        </span>
                        <span className="text-teal-200/75 text-xs">
                          <EditableText textKey="hero_feat_1_badge" defaultText="Automatic" />
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="font-medium text-white">
                          <EditableText
                            textKey="hero_feat_2_title"
                            defaultText="Optimize from start & auto-divide"
                          />
                        </span>
                        <span className="text-teal-200/75 text-xs">
                          <EditableText textKey="hero_feat_2_badge" defaultText="1-Click" />
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="font-medium text-white">
                          <EditableText
                            textKey="hero_feat_3_title"
                            defaultText="Shliach & Volunteer portals"
                          />
                        </span>
                        <span className="text-teal-200/75 text-xs">
                          <EditableText textKey="hero_feat_3_badge" defaultText="Built-in GPS" />
                        </span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="font-medium text-white">
                          <EditableText textKey="hero_feat_4_title" defaultText="Simple plans" />
                        </span>
                        <span className="font-mono tabular-nums text-teal-200 text-xs">
                          <EditablePrice priceKey="tier_price_starter" defaultUsd={0} />–
                          <EditablePrice priceKey="tier_price_enterprise" defaultUsd={79} />/mo
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-teal-200/65">
                    <EditableText
                      textKey="hero_footer"
                      defaultText={`${brandTitle} · Outreach Route Planning & Field Dispatch`}
                    />
                  </p>
                </aside>

                {/* Right Auth Canvas — crisp neutral workspace background */}
                <div className="flex flex-1 items-center justify-center bg-[#F7F9FC] px-5 py-10 sm:px-10 lg:col-span-7 xl:col-span-7">
                  <AuthPanel sessionNotice={sessionNotice} />
                </div>
              </div>
            ) : !user.emailVerified ? (
              /* Unverified Email Gate */
              <div className="flex flex-1 items-center justify-center p-6">
                <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                  <div className="flex items-center gap-2.5 text-slate-900">
                    <MailCheck className="h-5 w-5 text-[#0D7A6B]" aria-hidden="true" />
                    <h1 className="font-display text-lg font-semibold">
                      <EditableText
                        textKey="verify_email_title"
                        defaultText="Verify your email to continue"
                      />
                    </h1>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    We sent a verification link to <strong>{user.email}</strong>. Click the link in your inbox, then press <strong>Refresh Verification</strong>.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <button
                      type="button"
                      disabled={verifyingBusy}
                      onClick={async () => {
                        setVerifyingBusy(true);
                        try {
                          await user.reload();
                          const refreshed = auth.currentUser;
                          if (refreshed?.emailVerified) {
                            setUser({ ...refreshed } as User);
                            await loadWorkspaceData(refreshed);
                          } else {
                            showToast('Email is not verified yet. Check your inbox or spam folder.', 'error');
                          }
                        } finally {
                          setVerifyingBusy(false);
                        }
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-full bg-[#0D7A6B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A6357] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <EditableText textKey="verify_refresh_btn" defaultText="Refresh Verification" />
                    </button>
                    <button
                      type="button"
                      disabled={verifyingBusy}
                      onClick={async () => {
                        await sendEmailVerification(user);
                        showToast('Verification link re-sent.');
                      }}
                      className="min-h-[38px] rounded-full border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <EditableText textKey="verify_resend_btn" defaultText="Resend Email" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="min-h-[38px] rounded-full px-3 py-2 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              </div>
            ) : isVolunteerMode ? (
              /* ==============================================================
                 VOLUNTEER PORTAL — STRICTLY DO ROUTES ONLY, ZERO EDITS, NO MAP
                 ============================================================== */
              <div className="flex flex-1 flex-col min-h-screen bg-[#F7F9FC]">
                <header className="sticky top-0 z-30 bg-[#005147] text-white px-4 py-3 shadow-xs">
                  <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MivtzahBrandMark size="sm" />
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold truncate">
                          <EditableText
                            textKey="brand_title"
                            defaultText={workspaceSettings.brandTitle || 'Mivtzah Route'}
                          />
                        </p>
                        <p className="text-[11px] text-teal-200 truncate">
                          <EditableText
                            textKey="vol_mode_subtitle"
                            defaultText="Volunteer Route Mode"
                          />
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {canUseEditMode && (
                        <button
                          type="button"
                          onClick={() => setEditMode((prev) => !prev)}
                          className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold cursor-pointer ${
                            editMode
                              ? 'bg-amber-400 text-slate-950'
                              : 'border border-teal-300/40 text-teal-50 hover:bg-[#0A6A5E]'
                          }`}
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>{editMode ? 'Editing On' : 'Edit Mode'}</span>
                        </button>
                      )}
                      {routes.length > 1 && (
                        <select
                          aria-label="Select assigned route"
                          value={activeRoute?.id || ''}
                          onChange={(e) => handleSelectRouteUnified(e.target.value)}
                          className="max-w-[160px] min-h-[34px] rounded-lg border border-teal-700 bg-[#003E36] px-2.5 py-1 text-xs font-medium text-white"
                        >
                          {routes.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        className="min-h-[34px] inline-flex items-center gap-1.5 rounded-full border border-teal-300/40 px-3 py-1 text-xs font-medium text-teal-50 hover:bg-[#0A6A5E] cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Sign Out</span>
                      </button>
                    </div>
                  </div>
                </header>

                {toast && (
                  <div
                    role={toast.kind === 'error' ? 'alert' : 'status'}
                    className="mx-auto mt-3 w-full max-w-3xl px-4"
                  >
                    <div
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs ${
                        toast.kind === 'error'
                          ? 'border-red-200 bg-red-50 text-red-900'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-950'
                      }`}
                    >
                      <span>{toast.text}</span>
                      <button
                        type="button"
                        onClick={() => setToast(null)}
                        aria-label="Dismiss"
                        className="cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}

                <main className="flex-1 pb-10">
                  {dataLoading && routes.length === 0 ? (
                    <div className="p-12 text-center text-sm text-slate-500">
                      Loading your assigned route...
                    </div>
                  ) : !activeRoute ? (
                    <div className="mx-auto max-w-md px-4 py-16 text-center space-y-3">
                      <Navigation className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
                      <h1 className="font-display text-lg font-bold text-slate-900">
                        <EditableText textKey="vol_empty_title" defaultText="No Routes Assigned Yet" />
                      </h1>
                      <p className="text-xs text-slate-600">
                        <EditableText
                          textKey="vol_empty_desc"
                          multiline
                          defaultText={`Your Shliach will assign a route to your email (${user.email}). Once assigned, it will appear right here.`}
                        />
                      </p>
                    </div>
                  ) : (
                    <DriveModeView
                      route={activeRoute}
                      stops={stops}
                      isVolunteerMode
                      defaultServiceMinutes={workspaceSettings.defaultServiceMinutes || 5}
                      onOpenCheckIn={(stop) => setCheckInTargetStop(stop)}
                      onQuickMarkDone={handleQuickMarkDone}
                    />
                  )}
                </main>

                {checkInTargetStop && (
                  <CheckInModal
                    stop={checkInTargetStop}
                    project={activeProject}
                    route={activeRoute}
                    isVolunteerMode
                    hasNextStop={hasNextUncheckedStop}
                    onSubmit={handleConfirmCheckIn}
                    onClose={() => setCheckInTargetStop(null)}
                  />
                )}
              </div>
            ) : (
              /* ==============================================================
                 SHLIACH & ADMIN WORKSPACE — DEEP FOREST TEAL LEFT SIDEBAR
                 ============================================================== */
              <div className="flex flex-1 min-h-screen">
                {/* Desktop Fixed Forest Teal Left Sidebar (matches Screenshots 1, 2, 4) */}
                <aside className="hidden lg:flex lg:w-[232px] lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-screen">
                  {renderSidebarContent()}
                </aside>

                {/* Mobile Slide-Over Sidebar Drawer */}
                {mobileMenuOpen && (
                  <div className="fixed inset-0 z-50 flex lg:hidden">
                    <div
                      className="fixed inset-0 bg-slate-950/50"
                      onClick={() => setMobileMenuOpen(false)}
                    />
                    <div className="relative z-10 w-[256px] max-w-[82vw] h-full shadow-xl">
                      {renderSidebarContent(() => setMobileMenuOpen(false))}
                    </div>
                  </div>
                )}

                {/* Main Content Column */}
                <div className="flex-1 min-w-0 flex flex-col">
                  {/* Mobile Forest Teal Header Bar */}
                  <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-[#005147] px-4 py-3 text-white lg:hidden">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileMenuOpen(true)}
                        aria-label="Open menu"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#0A6A5E] text-white cursor-pointer"
                      >
                        <Menu className="h-5 w-5" aria-hidden="true" />
                      </button>
                      <span className="font-display text-sm font-bold truncate">{brandTitle}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {isAdmin && (
                        <select
                          aria-label="Admin preview account type"
                          value={adminViewAs}
                          onChange={(e) => setAdminViewAs(e.target.value as UserRole)}
                          className="min-h-[32px] rounded-md border border-teal-700 bg-[#003E36] px-2 py-1 text-[11px] font-semibold text-white capitalize"
                        >
                          <option value="admin">Admin</option>
                          <option value="shliach">Shliach</option>
                          <option value="volunteer">Volunteer</option>
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveTab('drive')}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-full bg-[#0D7A6B] px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        <span>Do Route</span>
                      </button>
                    </div>
                  </header>

                  {/* Non-blocking feedback toast */}
                  {toast && (
                    <div
                      role={toast.kind === 'error' ? 'alert' : 'status'}
                      className="px-4 pt-3 lg:px-6"
                    >
                      <div
                        className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
                          toast.kind === 'error'
                            ? 'border-red-200 bg-red-50 text-red-900'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-950'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{toast.text}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setToast(null)}
                          aria-label="Dismiss message"
                          className="rounded p-0.5 hover:bg-black/5 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}

                  <main className="flex-1 pb-20 lg:pb-0">
                    {dataLoading && projects.length === 0 && routes.length === 0 ? (
                      <div className="p-12 text-center text-sm text-slate-500">
                        Loading workspace routes and contacts...
                      </div>
                    ) : (
                      <>
                        {activeTab === 'projects' && (
                          <ProjectsView
                            projects={projects}
                            routes={routes}
                            activeProjectId={activeProject?.id || ''}
                            onOpenProject={(pid) => {
                              setActiveProjectId(pid);
                              const firstRoute = routes.find((r) => r.projectId === pid);
                              setActiveRouteId(firstRoute ? firstRoute.id : '');
                              setActiveTab('routes');
                            }}
                            onCreateProject={() => setProjectModalMode('create')}
                            onEditProject={(pid) => {
                              setActiveProjectId(pid);
                              setProjectModalMode('edit_type');
                            }}
                            onDuplicateProject={handleDuplicateProject}
                          />
                        )}

                        {activeTab === 'routes' && (
                          <RoutesPlannerView
                            isAdmin={isAdminView}
                            isVolunteerMode={false}
                            currentUid={user.uid}
                            projects={projects}
                            activeProject={activeProject}
                            onSelectProject={(pid) => {
                              setActiveProjectId(pid);
                              const firstRoute = routes.find((r) => r.projectId === pid);
                              setActiveRouteId(firstRoute ? firstRoute.id : '');
                            }}
                            onBackToProjects={() => setActiveTab('projects')}
                            onOpenProjectModal={(mode) => setProjectModalMode(mode)}
                            onDuplicateProject={handleDuplicateProject}
                            routes={
                              activeProject
                                ? routes.filter((r) => r.projectId === activeProject.id)
                                : routes
                            }
                            activeRoute={
                              activeProject && activeRoute?.projectId !== activeProject.id
                                ? null
                                : activeRoute
                            }
                            onSelectRoute={handleSelectRouteUnified}
                            onCreateRoute={handleCreateRoute}
                            onUpdateRouteMeta={handleUpdateRouteMeta}
                            onDeleteRoute={handleDeleteRoute}
                            onDuplicateRouteToProject={handleDuplicateRouteToProject}
                            stops={
                              activeProject && activeRoute?.projectId !== activeProject.id
                                ? []
                                : stops
                            }
                            contactLists={contactLists}
                            savedAddresses={savedAddresses}
                            projectAssignedMap={projectAssignedMap}
                            onAddContactsToProject={handleAddContactsToProject}
                            onRemoveContactsFromProject={handleRemoveContactsFromProject}
                            onAddProjectContactsToRoute={handleAddProjectContactsToRoute}
                            volunteers={volunteers}
                            defaultTravelMode={workspaceSettings.defaultTravelMode || 'DRIVING'}
                            defaultServiceMinutes={workspaceSettings.defaultServiceMinutes || 5}
                            startLocation={startLocation}
                            onSetStartLocation={setStartLocation}
                            optimizeRequestNonce={optimizeRequestNonce}
                            onOptimizeFastestRoute={handleOptimizeFastestRoute}
                            onOpenAutoDivide={() => {
                              if (activeRoute && stops.length >= 2) {
                                setAutoDivideTarget({ mode: 'route', route: activeRoute, stops });
                              }
                            }}
                            onAutoDivideAreaContacts={(areaContacts, areaLabel) => {
                              setAutoDivideTarget({
                                mode: 'contacts',
                                addresses: areaContacts,
                                prefix: areaLabel || 'Zone Route',
                              });
                            }}
                            onAddSingleStopToRoute={handleAddSingleStopToRoute}
                            onUpdateStopDetails={handleUpdateStopDetails}
                            onRemoveStop={handleRemoveStop}
                            onMoveStop={handleMoveStop}
                            onBulkUpdateStopTime={handleBulkUpdateStopTime}
                            onOpenCheckIn={(stop) => setCheckInTargetStop(stop)}
                            onQuickMarkDone={handleQuickMarkDone}
                            onOpenCustomFieldsModal={() => setCustomFieldsModalOpen(true)}
                            onEnterDriveMode={() => setActiveTab('drive')}
                            onRouteComputed={handleRouteComputed}
                            onAddAreaContactsToRoute={handleAddAreaContactsToRoute}
                            onCreateNewRouteFromArea={handleCreateNewRouteFromArea}
                          />
                        )}

                        {activeTab === 'drive' && (
                          <div>
                            {routes.length > 1 && (
                              <div className="border-b border-slate-200 bg-white px-4 py-3">
                                <div className="mx-auto max-w-3xl flex flex-wrap items-center justify-between gap-2">
                                  <label
                                    htmlFor="do-route-switcher"
                                    className="text-xs font-semibold text-slate-600"
                                  >
                                    Route:
                                  </label>
                                  <select
                                    id="do-route-switcher"
                                    value={activeRoute?.id || ''}
                                    onChange={(e) => handleSelectRouteUnified(e.target.value)}
                                    className="min-h-[36px] flex-1 max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-900"
                                  >
                                    {routes.map((r) => (
                                      <option key={r.id} value={r.id}>
                                        {r.title} ({r.stopsCount} stops)
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            )}
                            {activeRoute ? (
                              <DriveModeView
                                route={activeRoute}
                                stops={stops}
                                isVolunteerMode={false}
                                defaultServiceMinutes={workspaceSettings.defaultServiceMinutes || 5}
                                onOpenCheckIn={(stop) => setCheckInTargetStop(stop)}
                                onQuickMarkDone={handleQuickMarkDone}
                                onExit={() => setActiveTab('routes')}
                              />
                            ) : (
                              <div className="p-12 text-center text-sm text-slate-500">
                                Create a route first to start Do Route mode.
                              </div>
                            )}
                          </div>
                        )}

                        {activeTab === 'contacts' && (
                          <ContactsDirectoryView
                            activeProject={activeProject}
                            projects={projects}
                            contactLists={contactLists}
                            addresses={savedAddresses}
                            reports={reports}
                            onCreateContactList={handleCreateContactList}
                            onUpdateContactList={handleUpdateContactList}
                            onDeleteContactList={handleDeleteContactList}
                            onAddSingleContact={handleAddSingleContact}
                            onUpdateAddressDetails={handleUpdateAddressDetails}
                            onToggleContactMitzvah={handleToggleContactMitzvah}
                            onToggleContactDietary={handleToggleContactDietary}
                            onDeleteAddress={handleDeleteAddress}
                            onDeleteAddressesBatch={handleDeleteAddressesBatch}
                            onOpenBulkImport={(listId) => setImportModalListId(listId)}
                            onAssignContactsToListsAndProjects={
                              handleAssignContactsToListsAndProjects
                            }
                            onLoadAshlandSample={isAdminView ? handleLoadAshlandSample : undefined}
                          />
                        )}

                        {activeTab === 'reports' && (
                          <VolunteersReportsView
                            isAdmin={isAdminView}
                            isVolunteerMode={false}
                            projects={projects}
                            routes={routes}
                            volunteers={volunteers}
                            reports={reports}
                            activityLogs={activityLogs}
                            onCreateVolunteer={handleCreateVolunteer}
                            onUpdateVolunteer={handleUpdateVolunteer}
                            onToggleVolunteerActive={handleToggleVolunteerActive}
                            onDeleteVolunteer={handleDeleteVolunteer}
                            onUpdateCheckInReport={handleUpdateCheckInReport}
                            onDeleteCheckInReport={handleDeleteCheckInReport}
                            onDeleteActivityLog={handleDeleteActivityLog}
                          />
                        )}

                        {activeTab === 'history' && (
                          <HistoryPageView
                            isAdmin={isAdminView}
                            activityLogs={activityLogs}
                            reports={reports}
                            onDeleteActivityLog={handleDeleteActivityLog}
                            onDeleteCheckInReport={handleDeleteCheckInReport}
                          />
                        )}

                        {(activeTab === 'settings_account' || activeTab === 'settings_plans') && (
                          <PricingBillingView
                            profile={effectiveProfile}
                            routes={routes}
                            projectsCount={projects.length}
                            volunteersCount={volunteers.length}
                            savedContactsCount={savedAddresses.length}
                            workspaceSettings={workspaceSettings}
                            isAdminView={isAdminView}
                            activeSection={activeTab === 'settings_plans' ? 'plans' : 'account'}
                            onChangeSection={(sec) =>
                              setActiveTab(sec === 'plans' ? 'settings_plans' : 'settings_account')
                            }
                            onSignOut={() => void handleSignOut()}
                            onSavePricingDefaults={handleSavePricingDefaults}
                            onSavePricingConfig={handleSavePricingConfig}
                            onLookupPromoCode={lookupPromoCode}
                            onValidatePromoCode={handleValidatePromoCode}
                            onRedeemPromoCode={handleRedeemPromoCode}
                          />
                        )}

                        {activeTab === 'admin' && isAdminView && (
                          <AdminSettingsView
                            currentAdminUid={user.uid}
                            settings={workspaceSettings}
                            allUsers={allUsers}
                            activeSessions={activeSessions}
                            promoCodes={promoCodes}
                            customProjectTypes={customProjectTypes}
                            allProjects={adminAllProjects}
                            allRoutes={adminAllRoutes}
                            allVolunteers={adminAllVolunteers}
                            allCharges={adminAllCharges}
                            allReports={adminAllReports}
                            activityLogs={activityLogs}
                            editMode={editMode}
                            onToggleEditMode={() => setEditMode((prev) => !prev)}
                            onSaveSettings={handleSaveWorkspaceSettings}
                            onSavePricingConfig={handleSavePricingConfig}
                            onImpersonateUser={(u) => void handleImpersonateUser(u)}
                            onUpdateUserAccount={handleAdminUpdateUser}
                            onDeleteUserAccount={handleAdminDeleteUser}
                            onResetUserSession={handleResetUserSession}
                            onCreatePromoCode={handleCreatePromoCode}
                            onTogglePromoCodeActive={handleTogglePromoActive}
                            onDeletePromoCode={handleDeletePromoCode}
                            onDeleteCustomProjectType={handleDeleteCustomProjectType}
                            onDeleteProject={handleDeleteProject}
                            onDeleteRoute={handleDeleteRoute}
                            onDeleteVolunteer={handleDeleteVolunteer}
                            onDeleteCharge={handleDeleteChargeAdmin}
                            onDeleteCheckInReport={handleDeleteCheckInReport}
                            onDeleteActivityLog={handleDeleteActivityLog}
                          />
                        )}
                      </>
                    )}
                  </main>

                  {/* Sticky Mobile Bottom Navigation Bar */}
                  <nav
                    aria-label="Mobile quick navigation"
                    className="fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white px-1 py-1.5 lg:hidden shadow-sm"
                  >
                    {[
                      { id: 'projects' as NavTab, label: 'Projects', icon: FolderKanban },
                      { id: 'drive' as NavTab, label: 'Do Route', icon: Play },
                      { id: 'contacts' as NavTab, label: 'Contacts', icon: MapPin },
                      { id: 'history' as NavTab, label: 'History', icon: History },
                      { id: 'settings_account' as NavTab, label: 'Settings', icon: Settings },
                    ].map((tab) => {
                      const Icon = tab.icon;
                      const isActive =
                        activeTab === tab.id ||
                        (tab.id === 'projects' && activeTab === 'routes') ||
                        (tab.id === 'settings_account' && activeTab === 'settings_plans');
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-2.5 py-1 text-[10px] font-semibold cursor-pointer ${
                            isActive ? 'text-[#0D7A6B]' : 'text-slate-500'
                          }`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>

                {/* Modals & AI Help Drawer */}
                {importModalListId && (
                  <AddressImportModal
                    contactLists={contactLists}
                    defaultListId={importModalListId}
                    onImport={handleBulkImportContacts}
                    onClose={() => setImportModalListId(null)}
                  />
                )}

                {checkInTargetStop && (
                  <CheckInModal
                    stop={checkInTargetStop}
                    project={activeProject}
                    route={activeRoute}
                    isVolunteerMode={false}
                    hasNextStop={hasNextUncheckedStop}
                    onOpenManageFields={() => setCustomFieldsModalOpen(true)}
                    onSubmit={handleConfirmCheckIn}
                    onClose={() => setCheckInTargetStop(null)}
                  />
                )}

                {customFieldsModalOpen && (
                  <CustomFieldsModal
                    accountFields={profile?.accountCheckInFields || []}
                    routes={routes}
                    activeRoute={activeRoute}
                    onSaveAccountFields={handleSaveAccountCheckInFields}
                    onAssignFieldsToRoute={handleAssignFieldsToRoute}
                    onClose={() => setCustomFieldsModalOpen(false)}
                  />
                )}

                {projectModalMode && (
                  <ProjectModal
                    mode={projectModalMode}
                    activeProject={activeProject}
                    customProjectTypes={customProjectTypes}
                    onCreateProject={handleCreateProject}
                    onUpdateProjectType={handleUpdateProjectType}
                    onDeleteProject={handleDeleteProject}
                    onClose={() => setProjectModalMode(null)}
                  />
                )}

                {autoDivideTarget && autoDivideTarget.mode === 'route' && (
                  <AutoDivideModal
                    sourceLabel={autoDivideTarget.route.title}
                    defaultPrefix={autoDivideTarget.route.title.replace(/\s*·\s*Part\s*\d+$/i, '')}
                    items={autoDivideTarget.stops}
                    volunteers={volunteers}
                    onClose={() => setAutoDivideTarget(null)}
                    onConfirm={async ({ groups, routePrefix, assignedVolunteers }) => {
                      const res = await autoDivideRouteStops({
                        sourceRoute: autoDivideTarget.route,
                        groups,
                        routePrefix,
                        assignedVolunteers,
                      });
                      setStops(res.sourceStops);
                      setRoutes((prev) => [
                        ...res.createdRoutes,
                        ...prev.map((r) =>
                          r.id === res.updatedSourceRoute.id ? res.updatedSourceRoute : r
                        ),
                      ]);
                      setProjectAssignedMap((prev) => {
                        const next = { ...prev };
                        res.newAssignedEntries.forEach((entry) => {
                          next[entry.id] = entry;
                        });
                        return next;
                      });
                      void logHistory({
                        action: 'auto-divided route',
                        entityType: 'route',
                        entityId: autoDivideTarget.route.id,
                        entityLabel: routePrefix,
                        details: `Split into ${res.createdRoutes.length + 1} routes`,
                      });
                      showToast(
                        `Auto-divided into ${res.createdRoutes.length + 1} balanced routes.`
                      );
                    }}
                  />
                )}

                {autoDivideTarget && autoDivideTarget.mode === 'contacts' && activeProject && (
                  <AutoDivideModal
                    sourceLabel={`${autoDivideTarget.addresses.length} available contacts (${activeProject.name})`}
                    defaultPrefix={autoDivideTarget.prefix}
                    items={autoDivideTarget.addresses.map((a) => ({
                      ...a,
                      address: a.formattedAddress,
                    }))}
                    volunteers={volunteers}
                    onClose={() => setAutoDivideTarget(null)}
                    onConfirm={async ({ groups, routePrefix, assignedVolunteers }) => {
                      if (!user) return;
                      const limits = getPlanLimits(
                        effectiveProfile?.plan,
                        effectiveProfile?.compedAccess,
                        effectiveProfile ?? undefined,
                        workspaceSettings.planOverrides
                      );
                      if (
                        !isAdmin &&
                        !effectiveProfile?.compedAccess &&
                        limits.maxStopsPerRouteNum !== null &&
                        groups.some((g) => g.length > limits.maxStopsPerRouteNum!)
                      ) {
                        showToast(
                          `Your plan allows up to ${limits.maxStopsPerRouteNum} stops per route. Split into more routes or upgrade under Settings.`,
                          'error'
                        );
                        return;
                      }
                      const res = await autoDivideAddressesIntoNewRoutes({
                        ownerUid: activeOwnerUid,
                        projectId: activeProject.id,
                        groups,
                        routePrefix,
                        travelMode: workspaceSettings.defaultTravelMode || 'DRIVING',
                        defaultStopFeeCents: 0,
                        defaultServiceMinutes: workspaceSettings.defaultServiceMinutes || 5,
                        assignedVolunteers,
                      });
                      setRoutes((prev) => [...res.createdRoutes, ...prev]);
                      setProjectAssignedMap((prev) => {
                        const next = { ...prev };
                        res.newAssignedEntries.forEach((entry) => {
                          next[entry.id] = entry;
                        });
                        return next;
                      });
                      if (res.createdRoutes[0]) {
                        setActiveRouteId(res.createdRoutes[0].id);
                        setActiveTab('routes');
                      }
                      void logHistory({
                        action: 'auto-divided contacts into routes',
                        entityType: 'route',
                        entityLabel: routePrefix,
                        details: `Created ${res.createdRoutes.length} routes`,
                      });
                      showToast(
                        `Created ${res.createdRoutes.length} balanced routes from ${autoDivideTarget.addresses.length} contacts.`
                      );
                    }}
                  />
                )}

                {aiDrawerOpen && (
                  <AiAssistantDrawer
                    workspaceContext={{
                      activeProjectName: activeProject?.name,
                      activeProjectType: activeProject?.projectTypeName,
                      activeRouteTitle: activeRoute?.title,
                      stopsCount: stops.length,
                      checkedInCount: activeRoute?.checkedInCount,
                      role: effectiveRole,
                    }}
                    onClose={() => setAiDrawerOpen(false)}
                  />
                )}

                <PermissionsPromptModal enabled={Boolean(user)} />
              </div>
            )}

            <AdminPageFieldsDrawer
              open={canUseEditMode && editMode && fieldsDrawerOpen}
              pageTitle={currentEditablePageTitle}
              onClose={() => setFieldsDrawerOpen(false)}
            />
          </div>
        </AdminEditProvider>
      </APIProvider>
    </ErrorBoundary>
  );
}
