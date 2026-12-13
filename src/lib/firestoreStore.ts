import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AccessDetailTag,
  ActivityEntityType,
  ActivityLog,
  AnnouncementTone,
  BillingCharge,
  BillingCycle,
  ChargeStatus,
  CheckInOutcome,
  CheckInReport,
  ContactList,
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
  SCHEMA_LIMITS,
  TravelMode,
  UserProfile,
  UserRole,
  UserSession,
  VehicleType,
  Volunteer,
  WorkspaceSettings,
} from '../types/app';
import { normalizeAddressKey } from './dedupe';

const BOOTSTRAP_ADMIN_EMAIL = 'sholomberzwiebelphone@gmail.com';

function newId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function ensureUserProfile(
  user: User,
  preferredRole?: 'shliach' | 'volunteer'
): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      return data;
    }

    const isBootstrapAdmin = user.email === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified;
    const assignedRole: UserRole = isBootstrapAdmin
      ? 'admin'
      : preferredRole === 'volunteer'
      ? 'volunteer'
      : 'shliach';

    const profile: UserProfile = {
      uid: user.uid,
      email: (user.email || 'user@example.com').slice(0, SCHEMA_LIMITS.EMAIL_MAX),
      displayName: (user.displayName || user.email || 'Dispatcher').slice(0, SCHEMA_LIMITS.NAME_MAX),
      role: assignedRole,
      plan: 'starter',
      baseFeeCents: 900, // $9.00 base dispatch fee
      ratePerMileCents: 110, // $1.10 / mile
      ratePerStopCents: 150, // $1.50 / stop
      compedAccess: false,
      extraProjects: 0,
      extraStopsPerRoute: 0,
      extraVolunteers: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPricingDefaults(
  uid: string,
  updates: {
    plan: PlanTier;
    baseFeeCents: number;
    ratePerMileCents: number;
    ratePerStopCents: number;
    compedAccess?: boolean;
    compedReason?: string;
    extraProjects?: number;
    extraStopsPerRoute?: number;
    extraVolunteers?: number;
    subscriptionStatus?: 'none' | 'active' | 'canceled';
    subscriptionId?: string;
    subscriptionMode?: 'stripe' | 'google_pay' | 'sandbox';
    subscriptionMonthlyCents?: number;
    subscriptionRenewalDate?: string;
    subscriptionCanceledAt?: string;
    billingCycle?: BillingCycle;
    paymentMethodBrand?: string;
    paymentMethodLast4?: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      plan: updates.plan,
      baseFeeCents: Math.max(0, Math.round(updates.baseFeeCents)),
      ratePerMileCents: Math.max(0, Math.round(updates.ratePerMileCents)),
      ratePerStopCents: Math.max(0, Math.round(updates.ratePerStopCents)),
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.compedAccess === 'boolean') {
      payload.compedAccess = updates.compedAccess;
    }
    if (typeof updates.compedReason === 'string') {
      payload.compedReason = updates.compedReason.trim().slice(0, 200);
    }
    if (typeof updates.extraProjects === 'number') {
      payload.extraProjects = Math.min(500, Math.max(0, Math.round(updates.extraProjects)));
    }
    if (typeof updates.extraStopsPerRoute === 'number') {
      payload.extraStopsPerRoute = Math.min(5000, Math.max(0, Math.round(updates.extraStopsPerRoute)));
    }
    if (typeof updates.extraVolunteers === 'number') {
      payload.extraVolunteers = Math.min(5000, Math.max(0, Math.round(updates.extraVolunteers)));
    }
    if (
      updates.subscriptionStatus === 'none' ||
      updates.subscriptionStatus === 'active' ||
      updates.subscriptionStatus === 'canceled'
    ) {
      payload.subscriptionStatus = updates.subscriptionStatus;
    }
    if (typeof updates.subscriptionId === 'string') {
      payload.subscriptionId = updates.subscriptionId.trim().slice(0, 128);
    }
    if (
      updates.subscriptionMode === 'google_pay' ||
      updates.subscriptionMode === 'stripe' ||
      updates.subscriptionMode === 'sandbox'
    ) {
      payload.subscriptionMode = updates.subscriptionMode;
    }
    if (typeof updates.subscriptionMonthlyCents === 'number') {
      payload.subscriptionMonthlyCents = Math.min(
        10000000,
        Math.max(0, Math.round(updates.subscriptionMonthlyCents))
      );
    }
    if (typeof updates.subscriptionRenewalDate === 'string') {
      payload.subscriptionRenewalDate = updates.subscriptionRenewalDate.trim().slice(0, 40);
    }
    if (typeof updates.subscriptionCanceledAt === 'string') {
      payload.subscriptionCanceledAt = updates.subscriptionCanceledAt.trim().slice(0, 40);
    }
    if (updates.billingCycle === 'monthly' || updates.billingCycle === 'annual') {
      payload.billingCycle = updates.billingCycle;
    }
    if (typeof updates.paymentMethodBrand === 'string') {
      payload.paymentMethodBrand = updates.paymentMethodBrand.trim().slice(0, 32);
    }
    if (typeof updates.paymentMethodLast4 === 'string') {
      payload.paymentMethodLast4 = updates.paymentMethodLast4.replace(/\D/g, '').slice(0, 4);
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function sanitizeFieldDefinitions(
  fields: ProjectFieldDefinition[],
  maxCount: number
): ProjectFieldDefinition[] {
  const seen = new Set<string>();
  const cleaned: ProjectFieldDefinition[] = [];
  for (const field of fields) {
    if (cleaned.length >= maxCount) break;
    const label = String(field.label ?? '').trim().slice(0, 64);
    if (!label) continue;
    const rawId = String(field.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const id = rawId || newId('fld');
    if (seen.has(id)) continue;
    seen.add(id);
    const type =
      field.type === 'boolean' || field.type === 'number' || field.type === 'select'
        ? field.type
        : 'text';
    const options =
      type === 'select' && Array.isArray(field.options)
        ? field.options
            .map((o) => String(o ?? '').trim().slice(0, 48))
            .filter(Boolean)
            .slice(0, 12)
        : undefined;
    cleaned.push({
      id,
      label,
      type,
      ...(options && options.length > 0 ? { options } : {}),
    });
  }
  return cleaned;
}

export async function updateUserAccountCheckInFields(
  uid: string,
  fields: ProjectFieldDefinition[]
): Promise<ProjectFieldDefinition[]> {
  const path = `users/${uid}`;
  try {
    const cleaned = sanitizeFieldDefinitions(fields, 24);
    await updateDoc(doc(db, 'users', uid), {
      accountCheckInFields: cleaned,
      updatedAt: serverTimestamp(),
    });
    return cleaned;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Single Active Session Lock ---

export async function claimActiveUserSession(
  uid: string,
  sessionId: string,
  deviceLabel: string
): Promise<void> {
  const path = `userSessions/${uid}`;
  try {
    await setDoc(doc(db, 'userSessions', uid), {
      uid,
      sessionId: sessionId.slice(0, 128),
      deviceLabel: deviceLabel.slice(0, 160) || 'Web Browser',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToActiveSession(
  uid: string,
  onSession: (session: UserSession | null, hasPendingWrites: boolean) => void
): () => void {
  const path = `userSessions/${uid}`;
  return onSnapshot(
    doc(db, 'userSessions', uid),
    (snap) => {
      if (!snap.exists()) {
        onSession(null, snap.metadata.hasPendingWrites);
        return;
      }
      onSession(snap.data() as UserSession, snap.metadata.hasPendingWrites);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function clearActiveUserSession(uid: string): Promise<void> {
  const path = `userSessions/${uid}`;
  try {
    await deleteDoc(doc(db, 'userSessions', uid));
  } catch (error) {
    console.warn('Could not clear session lock:', error);
  }
}

export async function loadAllUserSessions(): Promise<UserSession[]> {
  const path = 'userSessions';
  try {
    const snap = await getDocs(query(collection(db, 'userSessions'), limit(200)));
    return snap.docs.map((d) => d.data() as UserSession);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// --- Admin Settings & User Management ---

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  brandTitle: 'Mivtzah Route',
  defaultServiceMinutes: 5,
  defaultTravelMode: 'DRIVING',
  freeOutreachMode: false,
  allowVolunteerStatusEdits: true,
  announcementEnabled: false,
  announcementText: '',
  announcementTone: 'info',
  textOverrides: {},
  priceOverrides: {},
  planOverrides: {},
  itemDiscounts: {},
  updatedByUid: '',
};

export async function loadWorkspaceSettings(): Promise<WorkspaceSettings> {
  const path = 'settings/workspace';
  try {
    const snap = await getDoc(doc(db, 'settings', 'workspace'));
    if (!snap.exists()) {
      return DEFAULT_WORKSPACE_SETTINGS;
    }
    return { ...DEFAULT_WORKSPACE_SETTINGS, ...(snap.data() as WorkspaceSettings) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveWorkspaceSettings(
  adminUid: string,
  updates: Omit<WorkspaceSettings, 'updatedByUid' | 'updatedAt'>
): Promise<WorkspaceSettings> {
  const path = 'settings/workspace';
  try {
    const cleanTextOverrides: Record<string, string> = {};
    if (updates.textOverrides) {
      Object.entries(updates.textOverrides)
        .slice(0, 450)
        .forEach(([k, v]) => {
          const cleanVal = String(v ?? '').trim().slice(0, 500);
          if (cleanVal) cleanTextOverrides[k.slice(0, 80)] = cleanVal;
        });
    }
    const cleanPriceOverrides: Record<string, number> = {};
    if (updates.priceOverrides) {
      Object.entries(updates.priceOverrides)
        .slice(0, 100)
        .forEach(([k, v]) => {
          const num = Number(v);
          if (Number.isFinite(num) && num >= 0 && num <= 100000) {
            cleanPriceOverrides[k.slice(0, 80)] = Math.round(num * 100) / 100;
          }
        });
    }
    const cleanPlanOverrides: Record<string, PlanOverrideConfig> = {};
    if (updates.planOverrides) {
      Object.entries(updates.planOverrides)
        .slice(0, 10)
        .forEach(([planId, cfg]) => {
          if (!cfg || typeof cfg !== 'object') return;
          const cleanCfg: PlanOverrideConfig = {};
          if (typeof cfg.name === 'string' && cfg.name.trim()) {
            cleanCfg.name = cfg.name.trim().slice(0, 60);
          }
          if ('maxProjectsNum' in cfg) {
            cleanCfg.maxProjectsNum =
              cfg.maxProjectsNum === null
                ? null
                : Math.min(10000, Math.max(1, Math.round(Number(cfg.maxProjectsNum) || 1)));
          }
          if ('maxStopsPerRouteNum' in cfg) {
            cleanCfg.maxStopsPerRouteNum =
              cfg.maxStopsPerRouteNum === null
                ? null
                : Math.min(50000, Math.max(1, Math.round(Number(cfg.maxStopsPerRouteNum) || 1)));
          }
          if ('maxVolunteersNum' in cfg) {
            cleanCfg.maxVolunteersNum =
              cfg.maxVolunteersNum === null
                ? null
                : Math.min(50000, Math.max(1, Math.round(Number(cfg.maxVolunteersNum) || 1)));
          }
          if (Object.keys(cleanCfg).length > 0) {
            cleanPlanOverrides[planId.slice(0, 40)] = cleanCfg;
          }
        });
    }
    const cleanItemDiscounts: Record<string, ItemDiscountConfig> = {};
    if (updates.itemDiscounts) {
      Object.entries(updates.itemDiscounts)
        .slice(0, 30)
        .forEach(([itemKey, disc]) => {
          if (!disc || typeof disc !== 'object') return;
          const type = disc.type === 'fixed' ? 'fixed' : 'percent';
          const rawVal = Number(disc.value);
          if (!Number.isFinite(rawVal) || rawVal <= 0) return;
          const value =
            type === 'percent'
              ? Math.min(100, Math.max(1, Math.round(rawVal * 100) / 100))
              : Math.min(100000, Math.max(0.01, Math.round(rawVal * 100) / 100));
          const cleanLabel = typeof disc.label === 'string' ? disc.label.trim().slice(0, 40) : '';
          cleanItemDiscounts[itemKey.slice(0, 80)] = {
            type,
            value,
            ...(cleanLabel ? { label: cleanLabel } : {}),
            active: Boolean(disc.active),
          };
        });
    }

    const tone: AnnouncementTone =
      updates.announcementTone === 'success' || updates.announcementTone === 'warning'
        ? updates.announcementTone
        : 'info';

    const payload: WorkspaceSettings = {
      brandTitle: updates.brandTitle.trim().slice(0, SCHEMA_LIMITS.NAME_MAX) || 'Mivtzah Route',
      defaultServiceMinutes: Math.min(480, Math.max(0, Math.round(updates.defaultServiceMinutes))),
      defaultTravelMode: updates.defaultTravelMode,
      freeOutreachMode: Boolean(updates.freeOutreachMode),
      allowVolunteerStatusEdits: Boolean(updates.allowVolunteerStatusEdits),
      announcementEnabled: Boolean(updates.announcementEnabled),
      announcementText: (updates.announcementText || '').trim().slice(0, 280),
      announcementTone: tone,
      textOverrides: cleanTextOverrides,
      priceOverrides: cleanPriceOverrides,
      planOverrides: cleanPlanOverrides,
      itemDiscounts: cleanItemDiscounts,
      updatedByUid: adminUid,
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'settings', 'workspace'), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadAllUserProfiles(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(200)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateUserAccount(
  targetUid: string,
  adminUid: string,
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
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const batch = writeBatch(db);
    const updatePayload: Record<string, unknown> = {
      role: updates.role,
      plan: updates.plan,
      compedAccess: updates.compedAccess,
      compedReason: updates.compedReason.trim().slice(0, 200),
      baseFeeCents: Math.max(0, Math.round(updates.baseFeeCents)),
      ratePerMileCents: Math.max(0, Math.round(updates.ratePerMileCents)),
      ratePerStopCents: Math.max(0, Math.round(updates.ratePerStopCents)),
      extraProjects: Math.min(500, Math.max(0, Math.round(updates.extraProjects ?? 0))),
      extraStopsPerRoute: Math.min(5000, Math.max(0, Math.round(updates.extraStopsPerRoute ?? 0))),
      extraVolunteers: Math.min(5000, Math.max(0, Math.round(updates.extraVolunteers ?? 0))),
      updatedAt: serverTimestamp(),
    };
    if (updates.displayName?.trim()) {
      updatePayload.displayName = updates.displayName.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    batch.update(doc(db, 'users', targetUid), updatePayload);
    if (updates.role === 'admin') {
      batch.set(doc(db, 'admins', targetUid), {
        grantedByUid: adminUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.delete(doc(db, 'admins', targetUid));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeleteUserAccount(targetUid: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', targetUid));
    batch.delete(doc(db, 'admins', targetUid));
    batch.delete(doc(db, 'userSessions', targetUid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Projects ---

export async function loadProjects(ownerUid: string): Promise<Project[]> {
  const path = 'projects';
  try {
    const q = query(
      collection(db, 'projects'),
      where('ownerUid', '==', ownerUid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Project, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createProject(
  ownerUid: string,
  name: string,
  description = '',
  projectType?: {
    projectTypeId: string;
    projectTypeName: string;
    customFields: ProjectFieldDefinition[];
    personStatuses: string[];
  },
  contactIds?: string[]
): Promise<Project> {
  const id = newId('prj');
  const path = `projects/${id}`;
  try {
    const cleanContactIds = Array.isArray(contactIds)
      ? Array.from(new Set(contactIds.filter((c) => typeof c === 'string' && c.trim().length > 0))).slice(0, 2000)
      : undefined;
    const payload = {
      ownerUid,
      name: name.trim().slice(0, SCHEMA_LIMITS.NAME_MAX),
      ...(description.trim() ? { description: description.trim().slice(0, SCHEMA_LIMITS.DESC_MAX) } : {}),
      ...(projectType
        ? {
            projectTypeId: projectType.projectTypeId.slice(0, 128),
            projectTypeName: projectType.projectTypeName.slice(0, 120),
            customFields: projectType.customFields.slice(0, 12),
            personStatuses: projectType.personStatuses.slice(0, 16),
          }
        : {}),
      ...(cleanContactIds && cleanContactIds.length > 0 ? { contactIds: cleanContactIds } : {}),
      status: 'active' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'projects', id), payload);
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProjectContacts(
  projectId: string,
  contactIds: string[]
): Promise<string[]> {
  const path = `projects/${projectId}`;
  try {
    const cleanIds = Array.from(
      new Set(contactIds.filter((c) => typeof c === 'string' && c.trim().length > 0))
    ).slice(0, 2000);
    await updateDoc(doc(db, 'projects', projectId), {
      contactIds: cleanIds,
      updatedAt: serverTimestamp(),
    });
    return cleanIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProjectTypeConfig(
  projectId: string,
  updates: {
    name?: string;
    description?: string;
    status?: 'active' | 'archived';
    projectTypeId: string;
    projectTypeName: string;
    customFields: ProjectFieldDefinition[];
    personStatuses: string[];
  }
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    const payload: Record<string, unknown> = {
      projectTypeId: updates.projectTypeId.slice(0, 128),
      projectTypeName: updates.projectTypeName.slice(0, 120),
      customFields: updates.customFields.slice(0, 12),
      personStatuses: updates.personStatuses.slice(0, 16),
      updatedAt: serverTimestamp(),
    };
    if (updates.name?.trim()) {
      payload.name = updates.name.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    if (typeof updates.description === 'string') {
      payload.description = updates.description.trim().slice(0, SCHEMA_LIMITS.DESC_MAX);
    }
    if (updates.status) {
      payload.status = updates.status;
    }
    await updateDoc(doc(db, 'projects', projectId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProjectWithRoutes(projectId: string): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    const routesSnap = await getDocs(
      query(collection(db, 'routes'), where('projectId', '==', projectId), limit(100))
    );
    const CHUNK = 250;
    for (const rDoc of routesSnap.docs) {
      const stopsSnap = await getDocs(query(collection(db, 'routes', rDoc.id, 'stops'), limit(500)));
      for (let i = 0; i < stopsSnap.docs.length; i += CHUNK) {
        const stopBatch = writeBatch(db);
        stopsSnap.docs.slice(i, i + CHUNK).forEach((s) => stopBatch.delete(s.ref));
        await stopBatch.commit();
      }
      await deleteDoc(rDoc.ref);
    }
    const locksSnap = await getDocs(
      query(collection(db, 'projects', projectId, 'assignedAddresses'), limit(2000))
    );
    for (let i = 0; i < locksSnap.docs.length; i += CHUNK) {
      const lockBatch = writeBatch(db);
      locksSnap.docs.slice(i, i + CHUNK).forEach((l) => lockBatch.delete(l.ref));
      await lockBatch.commit();
    }
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAllProjectsAdmin(): Promise<Project[]> {
  const path = 'projects';
  try {
    const snap = await getDocs(query(collection(db, 'projects'), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Project, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// --- Custom Project Types ---

export async function loadCustomProjectTypes(ownerUid: string): Promise<ProjectTypePreset[]> {
  const path = 'projectTypes';
  try {
    const q = query(
      collection(db, 'projectTypes'),
      where('ownerUid', '==', ownerUid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectTypePreset, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCustomProjectType(
  ownerUid: string,
  payload: {
    name: string;
    description?: string;
    customFields: ProjectFieldDefinition[];
    personStatuses: string[];
  }
): Promise<ProjectTypePreset> {
  const id = newId('ptp');
  const path = `projectTypes/${id}`;
  try {
    const docPayload = {
      ownerUid,
      name: payload.name.trim().slice(0, SCHEMA_LIMITS.NAME_MAX),
      ...(payload.description?.trim()
        ? { description: payload.description.trim().slice(0, SCHEMA_LIMITS.DESC_MAX) }
        : {}),
      customFields: payload.customFields.slice(0, 12),
      personStatuses: payload.personStatuses.slice(0, 16),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'projectTypes', id), docPayload);
    return { id, ...docPayload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCustomProjectType(templateId: string): Promise<void> {
  const path = `projectTypes/${templateId}`;
  try {
    await deleteDoc(doc(db, 'projectTypes', templateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadProjectAssignedAddresses(
  projectId: string
): Promise<Record<string, ProjectAssignedAddress>> {
  const path = `projects/${projectId}/assignedAddresses`;
  try {
    const snap = await getDocs(query(collection(db, 'projects', projectId, 'assignedAddresses'), limit(2000)));
    const map: Record<string, ProjectAssignedAddress> = {};
    snap.docs.forEach((d) => {
      map[d.id] = { id: d.id, ...(d.data() as Omit<ProjectAssignedAddress, 'id'>) };
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// --- Contact Lists & Saved Addresses ---

export async function loadContactLists(ownerUid: string): Promise<ContactList[]> {
  const path = 'contactLists';
  try {
    const q = query(
      collection(db, 'contactLists'),
      where('ownerUid', '==', ownerUid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContactList, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createContactList(
  ownerUid: string,
  name: string,
  description = ''
): Promise<ContactList> {
  const id = newId('lst');
  const path = `contactLists/${id}`;
  try {
    const payload = {
      ownerUid,
      name: name.trim().slice(0, SCHEMA_LIMITS.NAME_MAX),
      ...(description.trim() ? { description: description.trim().slice(0, SCHEMA_LIMITS.DESC_MAX) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'contactLists', id), payload);
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateContactList(
  listId: string,
  updates: { name: string; description?: string }
): Promise<void> {
  const path = `contactLists/${listId}`;
  try {
    await updateDoc(doc(db, 'contactLists', listId), {
      name: updates.name.trim().slice(0, SCHEMA_LIMITS.NAME_MAX),
      description: (updates.description || '').trim().slice(0, SCHEMA_LIMITS.DESC_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteContactListWithAddresses(
  listId: string,
  addressIdsInList: string[]
): Promise<void> {
  const path = `contactLists/${listId}`;
  try {
    const CHUNK = 250;
    for (let i = 0; i < addressIdsInList.length; i += CHUNK) {
      const batch = writeBatch(db);
      addressIdsInList.slice(i, i + CHUNK).forEach((aid) => {
        batch.delete(doc(db, 'addresses', aid));
      });
      if (i + CHUNK >= addressIdsInList.length) {
        batch.delete(doc(db, 'contactLists', listId));
      }
      await batch.commit();
    }
    if (addressIdsInList.length === 0) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'contactLists', listId));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadSavedAddresses(ownerUid: string): Promise<SavedAddress[]> {
  const path = 'addresses';
  try {
    const q = query(
      collection(db, 'addresses'),
      where('ownerUid', '==', ownerUid),
      orderBy('createdAt', 'desc'),
      limit(2000)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedAddress, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addSavedAddressesBatch(
  ownerUid: string,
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
    accessTag?: AccessDetailTag;
    gateCode?: string;
    customFieldValues?: Record<string, string>;
  }>,
  existingListAddresses: SavedAddress[]
): Promise<{ added: SavedAddress[]; skippedDuplicates: number }> {
  const path = 'addresses';
  try {
    const existingKeys: Record<string, boolean> = {};
    existingListAddresses
      .filter((a) => a.listId === listId)
      .forEach((a) => {
        existingKeys[a.normalizedKey] = true;
      });

    const added: SavedAddress[] = [];
    let skippedDuplicates = 0;

    const toWrite: Array<{ id: string; payload: Record<string, unknown> }> = [];
    for (const item of items) {
      const normalizedKey = normalizeAddressKey(item.formattedAddress, item.placeId);
      if (existingKeys[normalizedKey]) {
        skippedDuplicates += 1;
        continue;
      }
      existingKeys[normalizedKey] = true;

      const id = newId('adr');
      const payload = {
        ownerUid,
        listId,
        label: item.label.trim().slice(0, SCHEMA_LIMITS.NAME_MAX) || 'Stop',
        formattedAddress: item.formattedAddress.trim().slice(0, SCHEMA_LIMITS.ADDRESS_MAX),
        normalizedKey,
        lat: item.lat,
        lng: item.lng,
        ...(item.placeId ? { placeId: item.placeId.slice(0, 256) } : {}),
        ...(item.contactName?.trim() ? { contactName: item.contactName.trim().slice(0, SCHEMA_LIMITS.NAME_MAX) } : {}),
        ...(item.phone?.trim() ? { phone: item.phone.trim().slice(0, SCHEMA_LIMITS.PHONE_MAX) } : {}),
        ...(item.notes?.trim() ? { notes: item.notes.trim().slice(0, SCHEMA_LIMITS.NOTES_MAX) } : {}),
        ...(item.accessTag ? { accessTag: item.accessTag } : {}),
        ...(item.gateCode?.trim() ? { gateCode: item.gateCode.trim().slice(0, SCHEMA_LIMITS.GATE_CODE_MAX) } : {}),
        ...(item.customFieldValues && Object.keys(item.customFieldValues).length > 0
          ? { customFieldValues: item.customFieldValues }
          : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      toWrite.push({ id, payload });
      added.push({ id, ...payload } as SavedAddress);
    }

    const CHUNK = 250;
    for (let i = 0; i < toWrite.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const entry of toWrite.slice(i, i + CHUNK)) {
        batch.set(doc(db, 'addresses', entry.id), entry.payload);
      }
      await batch.commit();
    }

    return { added, skippedDuplicates };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAddressAccessDetails(
  addressId: string,
  updates: {
    label?: string;
    contactName?: string;
    phone?: string;
    formattedAddress?: string;
    accessTag: AccessDetailTag;
    gateCode?: string;
    notes?: string;
    personStatus?: string;
    customFieldValues?: Record<string, string>;
  }
): Promise<void> {
  const path = `addresses/${addressId}`;
  try {
    const payload: Record<string, unknown> = {
      accessTag: updates.accessTag,
      gateCode: updates.gateCode ? updates.gateCode.trim().slice(0, SCHEMA_LIMITS.GATE_CODE_MAX) : '',
      updatedAt: serverTimestamp(),
    };
    if (updates.label?.trim()) {
      payload.label = updates.label.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    if (typeof updates.contactName === 'string') {
      payload.contactName = updates.contactName.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    if (typeof updates.phone === 'string') {
      payload.phone = updates.phone.trim().slice(0, SCHEMA_LIMITS.PHONE_MAX);
    }
    if (updates.formattedAddress?.trim()) {
      payload.formattedAddress = updates.formattedAddress.trim().slice(0, SCHEMA_LIMITS.ADDRESS_MAX);
      payload.normalizedKey = normalizeAddressKey(updates.formattedAddress);
    }
    if (typeof updates.notes === 'string') {
      payload.notes = updates.notes.trim().slice(0, SCHEMA_LIMITS.NOTES_MAX);
    }
    if (typeof updates.personStatus === 'string') {
      payload.personStatus = updates.personStatus.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    if (updates.customFieldValues) {
      payload.customFieldValues = updates.customFieldValues;
    }
    await updateDoc(doc(db, 'addresses', addressId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedAddress(addressId: string): Promise<void> {
  const path = `addresses/${addressId}`;
  try {
    await deleteDoc(doc(db, 'addresses', addressId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteSavedAddressesBatch(addressIds: string[]): Promise<void> {
  const path = 'addresses';
  try {
    const CHUNK = 250;
    for (let i = 0; i < addressIds.length; i += CHUNK) {
      const batch = writeBatch(db);
      addressIds.slice(i, i + CHUNK).forEach((id) => {
        batch.delete(doc(db, 'addresses', id));
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Routes & Stops (with Project-Wide No-Doubles Lock) ---

export async function loadRoutes(ownerUid: string): Promise<RoutePlan[]> {
  const path = 'routes';
  try {
    const q = query(
      collection(db, 'routes'),
      where('ownerUid', '==', ownerUid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoutePlan, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAssignedRoutesForVolunteer(volunteerEmail: string): Promise<RoutePlan[]> {
  const path = 'routes';
  try {
    const q = query(
      collection(db, 'routes'),
      where('assignedVolunteerEmail', '==', volunteerEmail),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoutePlan, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createRoute(params: {
  ownerUid: string;
  projectId: string;
  title: string;
  areaLabel?: string;
  travelMode: TravelMode;
  customCheckInFields?: ProjectFieldDefinition[];
}): Promise<RoutePlan> {
  const id = newId('rte');
  const path = `routes/${id}`;
  try {
    const cleanedFields = params.customCheckInFields
      ? sanitizeFieldDefinitions(params.customCheckInFields, 16)
      : undefined;
    const payload = {
      ownerUid: params.ownerUid,
      projectId: params.projectId,
      title: params.title.trim().slice(0, SCHEMA_LIMITS.TITLE_MAX),
      ...(params.areaLabel?.trim() ? { areaLabel: params.areaLabel.trim().slice(0, SCHEMA_LIMITS.NAME_MAX) } : {}),
      status: 'draft' as const,
      travelMode: params.travelMode,
      distanceMeters: 0,
      durationSeconds: 0,
      estimatedChargeCents: 0,
      stopsCount: 0,
      checkedInCount: 0,
      ...(cleanedFields && cleanedFields.length > 0 ? { customCheckInFields: cleanedFields } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'routes', id), payload);
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRouteMetadata(
  routeId: string,
  updates: Partial<{
    title: string;
    areaLabel: string;
    status: RouteStatus;
    travelMode: TravelMode;
    assignedVolunteerId: string;
    assignedVolunteerName: string;
    assignedVolunteerEmail: string;
    distanceMeters: number;
    durationSeconds: number;
    estimatedChargeCents: number;
    stopsCount: number;
    checkedInCount: number;
    customCheckInFields: ProjectFieldDefinition[];
  }>
): Promise<void> {
  const path = `routes/${routeId}`;
  try {
    const payload: Record<string, unknown> = {
      ...updates,
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.title === 'string') {
      payload.title = updates.title.trim().slice(0, SCHEMA_LIMITS.TITLE_MAX) || 'Untitled Route';
    }
    if (typeof updates.areaLabel === 'string') {
      payload.areaLabel = updates.areaLabel.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    if (Array.isArray(updates.customCheckInFields)) {
      payload.customCheckInFields = sanitizeFieldDefinitions(updates.customCheckInFields, 16);
    }
    await updateDoc(doc(db, 'routes', routeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRouteWithStops(route: RoutePlan): Promise<void> {
  const path = `routes/${route.id}`;
  try {
    const stopsSnap = await getDocs(query(collection(db, 'routes', route.id, 'stops'), limit(250)));
    const batch = writeBatch(db);
    stopsSnap.docs.forEach((sDoc) => {
      const stopData = sDoc.data() as RouteStop;
      batch.delete(sDoc.ref);
      if (stopData.dedupeKey) {
        batch.delete(doc(db, 'projects', route.projectId, 'assignedAddresses', stopData.dedupeKey));
      }
    });
    batch.delete(doc(db, 'routes', route.id));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateRouteStopDetails(
  routeId: string,
  stopId: string,
  updates: {
    label?: string;
    contactName?: string;
    serviceMinutes?: number;
    stopFeeCents?: number;
    accessTag?: AccessDetailTag;
    gateCode?: string;
    personStatus?: string;
    checkInNote?: string;
  }
): Promise<void> {
  const path = `routes/${routeId}/stops/${stopId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.label?.trim()) {
      payload.label = updates.label.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    if (typeof updates.contactName === 'string') {
      payload.contactName = updates.contactName.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    if (typeof updates.serviceMinutes === 'number') {
      payload.serviceMinutes = Math.min(480, Math.max(0, Math.round(updates.serviceMinutes)));
    }
    if (typeof updates.stopFeeCents === 'number') {
      payload.stopFeeCents = Math.max(0, Math.round(updates.stopFeeCents));
    }
    if (updates.accessTag) {
      payload.accessTag = updates.accessTag;
    }
    if (typeof updates.gateCode === 'string') {
      payload.gateCode = updates.gateCode.trim().slice(0, SCHEMA_LIMITS.GATE_CODE_MAX);
    }
    if (typeof updates.personStatus === 'string') {
      payload.personStatus = updates.personStatus.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    if (typeof updates.checkInNote === 'string') {
      payload.checkInNote = updates.checkInNote.trim().slice(0, SCHEMA_LIMITS.NOTE_MAX);
    }
    await updateDoc(doc(db, 'routes', routeId, 'stops', stopId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadAllRoutesAdmin(): Promise<RoutePlan[]> {
  const path = 'routes';
  try {
    const snap = await getDocs(query(collection(db, 'routes'), orderBy('createdAt', 'desc'), limit(250)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoutePlan, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadRouteStops(routeId: string): Promise<RouteStop[]> {
  const path = `routes/${routeId}/stops`;
  try {
    const q = query(
      collection(db, 'routes', routeId, 'stops'),
      orderBy('sequenceIndex', 'asc'),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RouteStop, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addStopsToRouteWithDedupe(params: {
  route: RoutePlan;
  currentStopsCount: number;
  projectAssignedMap: Record<string, ProjectAssignedAddress>;
  defaultStopFeeCents: number;
  defaultServiceMinutes?: number;
  candidates: Array<{
    label: string;
    address: string;
    contactName?: string;
    lat: number;
    lng: number;
    placeId?: string;
    accessTag?: AccessDetailTag;
    gateCode?: string;
    serviceMinutes?: number;
  }>;
}): Promise<{
  addedStops: RouteStop[];
  skippedInProject: Array<{ address: string; existingRouteTitle: string }>;
}> {
  const path = `routes/${params.route.id}/stops`;
  try {
    const addedStops: RouteStop[] = [];
    const skippedInProject: Array<{ address: string; existingRouteTitle: string }> = [];
    const localSeen: Record<string, boolean> = {};
    const opsToWrite: Array<{
      stopId: string;
      dedupeKey: string;
      stopPayload: Record<string, unknown>;
      lockPayload: Record<string, unknown>;
    }> = [];

    let nextIndex = params.currentStopsCount;

    for (const candidate of params.candidates) {
      if (nextIndex >= 500) break;
      const dedupeKey = normalizeAddressKey(candidate.address, candidate.placeId);
      const existingProjectAssignment = params.projectAssignedMap[dedupeKey];

      if (existingProjectAssignment || localSeen[dedupeKey]) {
        skippedInProject.push({
          address: candidate.address,
          existingRouteTitle: existingProjectAssignment?.routeTitle || params.route.title,
        });
        continue;
      }
      localSeen[dedupeKey] = true;

      const stopId = newId('stp');
      const stopPayload = {
        routeId: params.route.id,
        projectId: params.route.projectId,
        dedupeKey,
        ownerUid: params.route.ownerUid,
        sequenceIndex: nextIndex,
        label: candidate.label.trim().slice(0, SCHEMA_LIMITS.NAME_MAX) || `Stop ${nextIndex + 1}`,
        address: candidate.address.trim().slice(0, SCHEMA_LIMITS.ADDRESS_MAX),
        ...(candidate.contactName?.trim()
          ? { contactName: candidate.contactName.trim().slice(0, SCHEMA_LIMITS.NAME_MAX) }
          : {}),
        lat: candidate.lat,
        lng: candidate.lng,
        ...(candidate.placeId ? { placeId: candidate.placeId.slice(0, 256) } : {}),
        ...(candidate.accessTag ? { accessTag: candidate.accessTag } : {}),
        ...(candidate.gateCode?.trim()
          ? { gateCode: candidate.gateCode.trim().slice(0, SCHEMA_LIMITS.GATE_CODE_MAX) }
          : {}),
        checkedIn: false,
        serviceMinutes: candidate.serviceMinutes ?? params.defaultServiceMinutes ?? 5,
        stopFeeCents: Math.max(0, Math.round(params.defaultStopFeeCents)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const lockPayload = {
        projectId: params.route.projectId,
        ownerUid: params.route.ownerUid,
        routeId: params.route.id,
        routeTitle: params.route.title.slice(0, SCHEMA_LIMITS.TITLE_MAX),
        normalizedAddress: candidate.address.trim().slice(0, SCHEMA_LIMITS.ADDRESS_MAX),
        createdAt: serverTimestamp(),
      };

      opsToWrite.push({ stopId, dedupeKey, stopPayload, lockPayload });
      addedStops.push({ id: stopId, ...stopPayload } as RouteStop);
      nextIndex += 1;
    }

    if (opsToWrite.length > 0) {
      const CHUNK = 150;
      for (let i = 0; i < opsToWrite.length; i += CHUNK) {
        const batch = writeBatch(db);
        const slice = opsToWrite.slice(i, i + CHUNK);
        for (const item of slice) {
          batch.set(doc(db, 'routes', params.route.id, 'stops', item.stopId), item.stopPayload);
          batch.set(
            doc(db, 'projects', params.route.projectId, 'assignedAddresses', item.dedupeKey),
            item.lockPayload
          );
        }
        if (i + CHUNK >= opsToWrite.length) {
          batch.update(doc(db, 'routes', params.route.id), {
            stopsCount: nextIndex,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }

    return { addedStops, skippedInProject };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeStopFromRouteWithDedupe(
  route: RoutePlan,
  stopToRemove: RouteStop,
  remainingStops: RouteStop[]
): Promise<void> {
  const path = `routes/${route.id}/stops/${stopToRemove.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'routes', route.id, 'stops', stopToRemove.id));
    batch.delete(doc(db, 'projects', route.projectId, 'assignedAddresses', stopToRemove.dedupeKey));

    remainingStops.forEach((s, idx) => {
      if (s.sequenceIndex !== idx) {
        batch.update(doc(db, 'routes', route.id, 'stops', s.id), {
          sequenceIndex: idx,
          updatedAt: serverTimestamp(),
        });
      }
    });

    const newCheckedInCount = remainingStops.filter((s) => s.checkedIn).length;
    batch.update(doc(db, 'routes', route.id), {
      stopsCount: remainingStops.length,
      checkedInCount: newCheckedInCount,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function reorderRouteStops(routeId: string, orderedStops: RouteStop[]): Promise<void> {
  const path = `routes/${routeId}/stops`;
  try {
    const batch = writeBatch(db);
    orderedStops.forEach((stop, idx) => {
      batch.update(doc(db, 'routes', routeId, 'stops', stop.id), {
        sequenceIndex: idx,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkUpdateStopsServiceTime(
  routeId: string,
  stopIds: string[],
  serviceMinutes: number,
  stopFeeCents?: number
): Promise<void> {
  const path = `routes/${routeId}/stops`;
  try {
    const clampedMinutes = Math.min(480, Math.max(0, Math.round(serviceMinutes)));
    const batch = writeBatch(db);
    stopIds.forEach((stopId) => {
      const updatePayload: Record<string, unknown> = {
        serviceMinutes: clampedMinutes,
        updatedAt: serverTimestamp(),
      };
      if (typeof stopFeeCents === 'number') {
        updatePayload.stopFeeCents = Math.max(0, Math.round(stopFeeCents));
      }
      batch.update(doc(db, 'routes', routeId, 'stops', stopId), updatePayload);
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function autoDivideRouteStops(params: {
  sourceRoute: RoutePlan;
  groups: RouteStop[][];
  routePrefix: string;
  assignedVolunteers?: Array<Volunteer | null>;
}): Promise<{
  updatedSourceRoute: RoutePlan;
  sourceStops: RouteStop[];
  createdRoutes: RoutePlan[];
  newAssignedEntries: ProjectAssignedAddress[];
}> {
  const path = `routes/${params.sourceRoute.id}`;
  try {
    const groups = params.groups.filter((g) => g.length > 0);
    if (groups.length < 2) {
      throw new Error('Auto-Divide requires at least 2 stop groups.');
    }

    const firstGroup = groups[0].map((s, idx) => ({ ...s, sequenceIndex: idx }));
    const movedGroups = groups.slice(1);
    const movedStopsFlat = movedGroups.flat();

    const firstVolunteer = params.assignedVolunteers?.[0] ?? null;
    const firstCheckedInCount = firstGroup.filter((s) => s.checkedIn).length;
    const firstTitle = `${params.routePrefix.trim() || params.sourceRoute.title} · Part 1`.slice(
      0,
      SCHEMA_LIMITS.TITLE_MAX
    );

    // Step 1: Update source route & Group 1 stops, remove moved stops & release their dedupe locks,
    // AND create new route header documents (routes must exist before stops subcollection batch).
    const step1Batch = writeBatch(db);

    firstGroup.forEach((s, idx) => {
      step1Batch.update(doc(db, 'routes', params.sourceRoute.id, 'stops', s.id), {
        sequenceIndex: idx,
        updatedAt: serverTimestamp(),
      });
    });

    movedStopsFlat.forEach((s) => {
      step1Batch.delete(doc(db, 'routes', params.sourceRoute.id, 'stops', s.id));
      step1Batch.delete(
        doc(db, 'projects', params.sourceRoute.projectId, 'assignedAddresses', s.dedupeKey)
      );
    });

    const sourceUpdatePayload: Record<string, unknown> = {
      title: firstTitle,
      stopsCount: firstGroup.length,
      checkedInCount: firstCheckedInCount,
      distanceMeters: 0,
      durationSeconds: 0,
      updatedAt: serverTimestamp(),
    };
    if (firstVolunteer) {
      sourceUpdatePayload.assignedVolunteerId = firstVolunteer.id;
      sourceUpdatePayload.assignedVolunteerName = firstVolunteer.name;
      sourceUpdatePayload.assignedVolunteerEmail = firstVolunteer.email;
    }
    step1Batch.update(doc(db, 'routes', params.sourceRoute.id), sourceUpdatePayload);

    const createdRoutes: RoutePlan[] = [];
    movedGroups.forEach((group, idx) => {
      const partNum = idx + 2;
      const newRouteId = newId('rte');
      const vol = params.assignedVolunteers?.[idx + 1] ?? null;
      const checkedCount = group.filter((s) => s.checkedIn).length;
      const newTitle = `${params.routePrefix.trim() || params.sourceRoute.title} · Part ${partNum}`.slice(
        0,
        SCHEMA_LIMITS.TITLE_MAX
      );

      const newRouteDoc = {
        ownerUid: params.sourceRoute.ownerUid,
        projectId: params.sourceRoute.projectId,
        title: newTitle,
        status: (checkedCount > 0 && checkedCount >= group.length
          ? 'completed'
          : checkedCount > 0
          ? 'active'
          : 'draft') as RouteStatus,
        travelMode: params.sourceRoute.travelMode,
        ...(vol
          ? {
              assignedVolunteerId: vol.id,
              assignedVolunteerName: vol.name,
              assignedVolunteerEmail: vol.email,
            }
          : {}),
        distanceMeters: 0,
        durationSeconds: 0,
        estimatedChargeCents: 0,
        stopsCount: group.length,
        checkedInCount: checkedCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      step1Batch.set(doc(db, 'routes', newRouteId), newRouteDoc);
      createdRoutes.push({ id: newRouteId, ...newRouteDoc });
    });

    await step1Batch.commit();

    // Step 2: Populate stops under each newly created route + recreate project dedupe locks
    const step2Batch = writeBatch(db);
    const newAssignedEntries: ProjectAssignedAddress[] = [];

    movedGroups.forEach((group, groupIdx) => {
      const targetRoute = createdRoutes[groupIdx];
      group.forEach((s, stopIdx) => {
        const newStopId = newId('stp');
        const stopPayload = {
          routeId: targetRoute.id,
          projectId: targetRoute.projectId,
          dedupeKey: s.dedupeKey,
          ownerUid: targetRoute.ownerUid,
          sequenceIndex: stopIdx,
          label: s.label.slice(0, SCHEMA_LIMITS.NAME_MAX),
          address: s.address.slice(0, SCHEMA_LIMITS.ADDRESS_MAX),
          ...(s.contactName ? { contactName: s.contactName.slice(0, SCHEMA_LIMITS.NAME_MAX) } : {}),
          lat: s.lat,
          lng: s.lng,
          ...(s.placeId ? { placeId: s.placeId.slice(0, 256) } : {}),
          checkedIn: Boolean(s.checkedIn),
          ...(s.checkedInAt ? { checkedInAt: s.checkedInAt } : {}),
          ...(s.checkedInByUid ? { checkedInByUid: s.checkedInByUid } : {}),
          ...(s.checkedInByName ? { checkedInByName: s.checkedInByName } : {}),
          ...(s.checkInNote ? { checkInNote: s.checkInNote } : {}),
          ...(s.checkInOutcome ? { checkInOutcome: s.checkInOutcome } : {}),
          ...(s.personStatus ? { personStatus: s.personStatus } : {}),
          ...(s.customFieldValues ? { customFieldValues: s.customFieldValues } : {}),
          ...(s.accessTag ? { accessTag: s.accessTag } : {}),
          ...(s.gateCode ? { gateCode: s.gateCode } : {}),
          serviceMinutes: s.serviceMinutes ?? 5,
          stopFeeCents: s.stopFeeCents ?? 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        const lockPayload = {
          projectId: targetRoute.projectId,
          ownerUid: targetRoute.ownerUid,
          routeId: targetRoute.id,
          routeTitle: targetRoute.title.slice(0, SCHEMA_LIMITS.TITLE_MAX),
          normalizedAddress: s.address.slice(0, SCHEMA_LIMITS.ADDRESS_MAX),
          createdAt: serverTimestamp(),
        };

        step2Batch.set(doc(db, 'routes', targetRoute.id, 'stops', newStopId), stopPayload);
        step2Batch.set(
          doc(db, 'projects', targetRoute.projectId, 'assignedAddresses', s.dedupeKey),
          lockPayload
        );
        newAssignedEntries.push({ id: s.dedupeKey, ...lockPayload });
      });
    });

    await step2Batch.commit();

    const updatedSourceRoute: RoutePlan = {
      ...params.sourceRoute,
      title: firstTitle,
      stopsCount: firstGroup.length,
      checkedInCount: firstCheckedInCount,
      distanceMeters: 0,
      durationSeconds: 0,
      ...(firstVolunteer
        ? {
            assignedVolunteerId: firstVolunteer.id,
            assignedVolunteerName: firstVolunteer.name,
            assignedVolunteerEmail: firstVolunteer.email,
          }
        : {}),
    };

    return {
      updatedSourceRoute,
      sourceStops: firstGroup,
      createdRoutes,
      newAssignedEntries,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function autoDivideAddressesIntoNewRoutes(params: {
  ownerUid: string;
  projectId: string;
  groups: SavedAddress[][];
  routePrefix: string;
  travelMode: TravelMode;
  defaultStopFeeCents: number;
  defaultServiceMinutes: number;
  assignedVolunteers?: Array<Volunteer | null>;
}): Promise<{
  createdRoutes: RoutePlan[];
  newAssignedEntries: ProjectAssignedAddress[];
}> {
  const path = 'routes';
  try {
    const groups = params.groups.filter((g) => g.length > 0);
    if (groups.length === 0) {
      return { createdRoutes: [], newAssignedEntries: [] };
    }

    // Step 1: Create route headers first (Firestore exists() rule on stops requires routes to exist pre-batch)
    const step1Batch = writeBatch(db);
    const createdRoutes: RoutePlan[] = [];

    groups.forEach((group, idx) => {
      const routeId = newId('rte');
      const vol = params.assignedVolunteers?.[idx] ?? null;
      const title = `${params.routePrefix.trim() || 'Auto Route'} · Part ${idx + 1}`.slice(
        0,
        SCHEMA_LIMITS.TITLE_MAX
      );
      const payload = {
        ownerUid: params.ownerUid,
        projectId: params.projectId,
        title,
        status: 'draft' as const,
        travelMode: params.travelMode,
        ...(vol
          ? {
              assignedVolunteerId: vol.id,
              assignedVolunteerName: vol.name,
              assignedVolunteerEmail: vol.email,
            }
          : {}),
        distanceMeters: 0,
        durationSeconds: 0,
        estimatedChargeCents: 0,
        stopsCount: group.length,
        checkedInCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      step1Batch.set(doc(db, 'routes', routeId), payload);
      createdRoutes.push({ id: routeId, ...payload });
    });

    await step1Batch.commit();

    // Step 2: Create stops + project dedupe locks (chunked to stay safely under Firestore's 500-op batch limit)
    const newAssignedEntries: ProjectAssignedAddress[] = [];
    const pendingWrites: Array<{
      routeId: string;
      stopId: string;
      dedupeKey: string;
      stopPayload: Record<string, unknown>;
      lockPayload: Record<string, unknown>;
    }> = [];

    groups.forEach((group, groupIdx) => {
      const targetRoute = createdRoutes[groupIdx];
      group.forEach((addr, stopIdx) => {
        const stopId = newId('stp');
        const stopPayload = {
          routeId: targetRoute.id,
          projectId: params.projectId,
          dedupeKey: addr.normalizedKey,
          ownerUid: params.ownerUid,
          sequenceIndex: stopIdx,
          label: addr.label.slice(0, SCHEMA_LIMITS.NAME_MAX) || `Stop ${stopIdx + 1}`,
          address: addr.formattedAddress.slice(0, SCHEMA_LIMITS.ADDRESS_MAX),
          ...(addr.contactName
            ? { contactName: addr.contactName.slice(0, SCHEMA_LIMITS.NAME_MAX) }
            : {}),
          lat: addr.lat,
          lng: addr.lng,
          ...(addr.placeId ? { placeId: addr.placeId.slice(0, 256) } : {}),
          ...(addr.accessTag ? { accessTag: addr.accessTag } : {}),
          ...(addr.gateCode ? { gateCode: addr.gateCode } : {}),
          ...(addr.personStatus ? { personStatus: addr.personStatus } : {}),
          checkedIn: false,
          serviceMinutes: params.defaultServiceMinutes,
          stopFeeCents: Math.max(0, Math.round(params.defaultStopFeeCents)),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        const lockPayload = {
          projectId: params.projectId,
          ownerUid: params.ownerUid,
          routeId: targetRoute.id,
          routeTitle: targetRoute.title.slice(0, SCHEMA_LIMITS.TITLE_MAX),
          normalizedAddress: addr.formattedAddress.slice(0, SCHEMA_LIMITS.ADDRESS_MAX),
          createdAt: serverTimestamp(),
        };

        pendingWrites.push({
          routeId: targetRoute.id,
          stopId,
          dedupeKey: addr.normalizedKey,
          stopPayload,
          lockPayload,
        });
        newAssignedEntries.push({ id: addr.normalizedKey, ...lockPayload });
      });
    });

    const CHUNK = 150;
    for (let i = 0; i < pendingWrites.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const item of pendingWrites.slice(i, i + CHUNK)) {
        batch.set(doc(db, 'routes', item.routeId, 'stops', item.stopId), item.stopPayload);
        batch.set(
          doc(db, 'projects', params.projectId, 'assignedAddresses', item.dedupeKey),
          item.lockPayload
        );
      }
      await batch.commit();
    }

    return { createdRoutes, newAssignedEntries };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function duplicateRouteToProject(params: {
  ownerUid: string;
  sourceRoute: RoutePlan;
  targetProjectId: string;
  newTitle: string;
  existingTargetAssignedMap?: Record<string, ProjectAssignedAddress>;
}): Promise<{
  createdRoute: RoutePlan;
  addedCount: number;
  skippedCount: number;
  addedStops: RouteStop[];
}> {
  const path = `routes`;
  try {
    const sourceStops = await loadRouteStops(params.sourceRoute.id);
    const targetAssignedMap =
      params.existingTargetAssignedMap ??
      (await loadProjectAssignedAddresses(params.targetProjectId));

    const createdRoute = await createRoute({
      ownerUid: params.ownerUid,
      projectId: params.targetProjectId,
      title: params.newTitle.trim() || `${params.sourceRoute.title} (Copy)`,
      areaLabel: params.sourceRoute.areaLabel,
      travelMode: params.sourceRoute.travelMode,
      customCheckInFields: params.sourceRoute.customCheckInFields,
    });

    const { addedStops, skippedInProject } = await addStopsToRouteWithDedupe({
      route: createdRoute,
      currentStopsCount: 0,
      projectAssignedMap: targetAssignedMap,
      defaultStopFeeCents: 0,
      defaultServiceMinutes: 5,
      candidates: sourceStops.map((s) => ({
        label: s.label,
        address: s.address,
        contactName: s.contactName,
        lat: s.lat,
        lng: s.lng,
        placeId: s.placeId,
        accessTag: s.accessTag,
        gateCode: s.gateCode,
        serviceMinutes: s.serviceMinutes,
      })),
    });

    const finalRoute: RoutePlan = {
      ...createdRoute,
      stopsCount: addedStops.length,
    };

    return {
      createdRoute: finalRoute,
      addedCount: addedStops.length,
      skippedCount: skippedInProject.length,
      addedStops,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function duplicateProjectWithRoutes(params: {
  ownerUid: string;
  sourceProject: Project;
  sourceRoutes: RoutePlan[];
  newName?: string;
}): Promise<{
  createdProject: Project;
  createdRoutes: RoutePlan[];
}> {
  const path = 'projects';
  try {
    const projectType = params.sourceProject.projectTypeId
      ? {
          projectTypeId: params.sourceProject.projectTypeId,
          projectTypeName: params.sourceProject.projectTypeName || 'Outreach Project',
          customFields: params.sourceProject.customFields || [],
          personStatuses: params.sourceProject.personStatuses || [],
        }
      : undefined;

    const createdProject = await createProject(
      params.ownerUid,
      (params.newName || `${params.sourceProject.name} (Copy)`).trim(),
      params.sourceProject.description || '',
      projectType,
      params.sourceProject.contactIds || []
    );

    const createdRoutes: RoutePlan[] = [];
    const targetAssignedMap: Record<string, ProjectAssignedAddress> = {};

    for (const srcRoute of params.sourceRoutes) {
      const res = await duplicateRouteToProject({
        ownerUid: params.ownerUid,
        sourceRoute: srcRoute,
        targetProjectId: createdProject.id,
        newTitle: srcRoute.title,
        existingTargetAssignedMap: targetAssignedMap,
      });
      res.addedStops.forEach((s) => {
        targetAssignedMap[s.dedupeKey] = {
          id: s.dedupeKey,
          projectId: createdProject.id,
          ownerUid: params.ownerUid,
          routeId: res.createdRoute.id,
          routeTitle: res.createdRoute.title,
          normalizedAddress: s.address,
        };
      });
      createdRoutes.push(res.createdRoute);
    }

    return { createdProject, createdRoutes };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function checkInAtStop(params: {
  route: RoutePlan;
  stop: RouteStop;
  allStops: RouteStop[];
  actorUid: string;
  actorName: string;
  actorEmail?: string;
  outcome: CheckInOutcome;
  personStatus?: string;
  customFieldValues?: Record<string, string>;
  accessTag: AccessDetailTag;
  gateCode?: string;
  note: string;
  matchingAddressIds?: string[];
}): Promise<CheckInReport> {
  const path = `routes/${params.route.id}/stops/${params.stop.id}`;
  try {
    const nowIso = new Date().toISOString();
    const checkinId = newId('chk');
    const batch = writeBatch(db);
    const cleanGateCode = params.gateCode?.trim().slice(0, SCHEMA_LIMITS.GATE_CODE_MAX) || '';
    const cleanNote = params.note.trim().slice(0, SCHEMA_LIMITS.NOTE_MAX);
    const cleanPersonStatus = params.personStatus?.trim().slice(0, SCHEMA_LIMITS.NAME_MAX) || '';
    const cleanFieldValues: Record<string, string> = {};
    if (params.customFieldValues) {
      Object.entries(params.customFieldValues)
        .slice(0, 24)
        .forEach(([k, v]) => {
          const val = String(v ?? '').trim();
          if (val) {
            cleanFieldValues[k.slice(0, 64)] = val.slice(0, 120);
          }
        });
    }

    const effectiveAccessTag: AccessDetailTag =
      params.outcome === 'moved' ? 'moved' : params.accessTag;

    batch.update(doc(db, 'routes', params.route.id, 'stops', params.stop.id), {
      checkedIn: true,
      checkedInAt: nowIso,
      checkedInByUid: params.actorUid,
      checkedInByName: params.actorName.slice(0, SCHEMA_LIMITS.NAME_MAX),
      checkInOutcome: params.outcome,
      ...(cleanPersonStatus ? { personStatus: cleanPersonStatus } : {}),
      ...(Object.keys(cleanFieldValues).length > 0 ? { customFieldValues: cleanFieldValues } : {}),
      accessTag: effectiveAccessTag,
      gateCode: cleanGateCode,
      ...(cleanNote ? { checkInNote: cleanNote } : {}),
      updatedAt: serverTimestamp(),
    });

    const newCheckedInCount = params.allStops.filter(
      (s) => s.id === params.stop.id || s.checkedIn
    ).length;

    const nextStatus: RouteStatus =
      newCheckedInCount >= params.allStops.length && params.allStops.length > 0
        ? 'completed'
        : 'active';

    batch.update(doc(db, 'routes', params.route.id), {
      checkedInCount: newCheckedInCount,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    // When owner checks in, persist future address access details & person status back to Contact Directory
    if (
      params.actorUid === params.route.ownerUid &&
      params.matchingAddressIds &&
      params.matchingAddressIds.length > 0
    ) {
      params.matchingAddressIds.forEach((adrId) => {
        const addrUpdates: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (effectiveAccessTag !== 'none' || cleanGateCode.length > 0) {
          addrUpdates.accessTag = effectiveAccessTag;
          addrUpdates.gateCode = cleanGateCode;
        }
        if (cleanPersonStatus) {
          addrUpdates.personStatus = cleanPersonStatus;
        }
        if (Object.keys(cleanFieldValues).length > 0) {
          addrUpdates.customFieldValues = cleanFieldValues;
        }
        batch.update(doc(db, 'addresses', adrId), addrUpdates);
      });
    }

    const reportPayload = {
      ownerUid: params.route.ownerUid,
      projectId: params.route.projectId,
      routeId: params.route.id,
      routeTitle: params.route.title.slice(0, SCHEMA_LIMITS.TITLE_MAX),
      stopId: params.stop.id,
      stopLabel: params.stop.label.slice(0, SCHEMA_LIMITS.NAME_MAX),
      stopAddress: params.stop.address.slice(0, SCHEMA_LIMITS.ADDRESS_MAX),
      volunteerUid: params.actorUid,
      volunteerName: params.actorName.slice(0, SCHEMA_LIMITS.NAME_MAX),
      ...(params.actorEmail ? { volunteerEmail: params.actorEmail.slice(0, SCHEMA_LIMITS.EMAIL_MAX) } : {}),
      outcome: params.outcome,
      ...(cleanPersonStatus ? { personStatus: cleanPersonStatus } : {}),
      ...(Object.keys(cleanFieldValues).length > 0 ? { customFieldValues: cleanFieldValues } : {}),
      accessTag: effectiveAccessTag,
      ...(cleanGateCode ? { gateCode: cleanGateCode } : {}),
      ...(cleanNote ? { note: cleanNote } : {}),
      lat: params.stop.lat,
      lng: params.stop.lng,
      checkedInAt: serverTimestamp(),
    };

    batch.set(doc(db, 'checkins', checkinId), reportPayload);
    await batch.commit();

    return {
      id: checkinId,
      ...reportPayload,
      checkedInAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Volunteers ---

export async function loadVolunteers(ownerUid: string): Promise<Volunteer[]> {
  const path = 'volunteers';
  try {
    const q = query(
      collection(db, 'volunteers'),
      where('ownerUid', '==', ownerUid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Volunteer, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createVolunteer(params: {
  ownerUid: string;
  name: string;
  email: string;
  phone?: string;
  vehicleType: VehicleType;
}): Promise<Volunteer> {
  const id = newId('vol');
  const path = `volunteers/${id}`;
  try {
    const payload = {
      ownerUid: params.ownerUid,
      name: params.name.trim().slice(0, SCHEMA_LIMITS.NAME_MAX),
      email: params.email.trim().toLowerCase().slice(0, SCHEMA_LIMITS.EMAIL_MAX),
      ...(params.phone?.trim() ? { phone: params.phone.trim().slice(0, SCHEMA_LIMITS.PHONE_MAX) } : {}),
      vehicleType: params.vehicleType,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'volunteers', id), payload);
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleVolunteerActive(volunteerId: string, active: boolean): Promise<void> {
  const path = `volunteers/${volunteerId}`;
  try {
    await updateDoc(doc(db, 'volunteers', volunteerId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateVolunteerDetails(
  volunteerId: string,
  updates: {
    name: string;
    email: string;
    phone?: string;
    vehicleType: VehicleType;
    active: boolean;
  }
): Promise<void> {
  const path = `volunteers/${volunteerId}`;
  try {
    await updateDoc(doc(db, 'volunteers', volunteerId), {
      name: updates.name.trim().slice(0, SCHEMA_LIMITS.NAME_MAX),
      email: updates.email.trim().toLowerCase().slice(0, SCHEMA_LIMITS.EMAIL_MAX),
      phone: (updates.phone || '').trim().slice(0, SCHEMA_LIMITS.PHONE_MAX),
      vehicleType: updates.vehicleType,
      active: updates.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVolunteer(volunteerId: string): Promise<void> {
  const path = `volunteers/${volunteerId}`;
  try {
    await deleteDoc(doc(db, 'volunteers', volunteerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAllVolunteersAdmin(): Promise<Volunteer[]> {
  const path = 'volunteers';
  try {
    const snap = await getDocs(query(collection(db, 'volunteers'), orderBy('createdAt', 'desc'), limit(250)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Volunteer, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// --- Billing & Client Charges ---

export async function loadBillingCharges(ownerUid: string): Promise<BillingCharge[]> {
  const path = 'charges';
  try {
    const q = query(
      collection(db, 'charges'),
      where('ownerUid', '==', ownerUid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BillingCharge, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createBillingCharge(params: {
  ownerUid: string;
  projectId: string;
  routeId: string;
  routeTitle: string;
  clientName: string;
  clientEmail: string;
  baseFeeCents: number;
  mileageFeeCents: number;
  stopFeeCents: number;
  discountCents?: number;
  promoCode?: string;
  isComped?: boolean;
  notes?: string;
}): Promise<BillingCharge> {
  const id = newId('chg');
  const path = `charges/${id}`;
  try {
    const subtotal = params.baseFeeCents + params.mileageFeeCents + params.stopFeeCents;
    const discountCents = params.isComped
      ? subtotal
      : Math.min(subtotal, Math.max(0, Math.round(params.discountCents ?? 0)));
    const amountCents = Math.max(0, subtotal - discountCents);
    const isComped = Boolean(params.isComped || amountCents === 0);

    const payload = {
      ownerUid: params.ownerUid,
      projectId: params.projectId,
      routeId: params.routeId,
      routeTitle: params.routeTitle.slice(0, SCHEMA_LIMITS.TITLE_MAX),
      clientName: params.clientName.trim().slice(0, SCHEMA_LIMITS.NAME_MAX),
      clientEmail: params.clientEmail.trim().slice(0, SCHEMA_LIMITS.EMAIL_MAX),
      amountCents,
      baseFeeCents: params.baseFeeCents,
      mileageFeeCents: params.mileageFeeCents,
      stopFeeCents: params.stopFeeCents,
      status: isComped ? ('paid' as const) : ('pending' as const),
      ...(isComped ? { isComped: true, paymentReference: params.promoCode ? `PROMO-${params.promoCode}` : 'FREE-COMP' } : {}),
      ...(params.promoCode ? { promoCode: params.promoCode.toUpperCase().slice(0, 64) } : {}),
      ...(discountCents > 0 ? { discountCents } : {}),
      ...(params.notes?.trim() ? { notes: params.notes.trim().slice(0, SCHEMA_LIMITS.NOTE_MAX) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'charges', id), payload);
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBillingChargeStatus(
  chargeId: string,
  status: ChargeStatus,
  paymentReference?: string
): Promise<void> {
  const path = `charges/${chargeId}`;
  try {
    await updateDoc(doc(db, 'charges', chargeId), {
      status,
      ...(paymentReference?.trim()
        ? { paymentReference: paymentReference.trim().slice(0, SCHEMA_LIMITS.NAME_MAX) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function waiveChargeAsFree(chargeId: string, reason = 'Admin Complimentary Grant'): Promise<void> {
  const path = `charges/${chargeId}`;
  try {
    await updateDoc(doc(db, 'charges', chargeId), {
      amountCents: 0,
      baseFeeCents: 0,
      mileageFeeCents: 0,
      stopFeeCents: 0,
      status: 'paid',
      isComped: true,
      paymentReference: 'ADMIN-FREE',
      notes: reason.slice(0, SCHEMA_LIMITS.NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateBillingChargeDetails(
  chargeId: string,
  updates: {
    clientName: string;
    clientEmail: string;
    notes?: string;
    amountCents?: number;
  }
): Promise<void> {
  const path = `charges/${chargeId}`;
  try {
    const payload: Record<string, unknown> = {
      clientName: updates.clientName.trim().slice(0, SCHEMA_LIMITS.NAME_MAX),
      clientEmail: updates.clientEmail.trim().slice(0, SCHEMA_LIMITS.EMAIL_MAX),
      notes: (updates.notes || '').trim().slice(0, SCHEMA_LIMITS.NOTE_MAX),
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.amountCents === 'number') {
      payload.amountCents = Math.max(0, Math.round(updates.amountCents));
    }
    await updateDoc(doc(db, 'charges', chargeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBillingCharge(chargeId: string): Promise<void> {
  const path = `charges/${chargeId}`;
  try {
    await deleteDoc(doc(db, 'charges', chargeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadAllBillingChargesAdmin(): Promise<BillingCharge[]> {
  const path = 'charges';
  try {
    const snap = await getDocs(query(collection(db, 'charges'), orderBy('createdAt', 'desc'), limit(250)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BillingCharge, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// --- Promo Codes ---

export async function loadPromoCodes(ownerUid: string, isAdmin: boolean): Promise<PromoCode[]> {
  const path = 'promoCodes';
  try {
    const q = isAdmin
      ? query(collection(db, 'promoCodes'), orderBy('createdAt', 'desc'), limit(100))
      : query(collection(db, 'promoCodes'), where('ownerUid', '==', ownerUid), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PromoCode, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function lookupPromoCode(rawCode: string): Promise<PromoCode | null> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 2) return null;
  const path = `promoCodes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'promoCodes', code));
    if (!snap.exists()) return null;
    const data = snap.data() as Omit<PromoCode, 'id'>;
    return { id: snap.id, ...data };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createPromoCode(params: {
  ownerUid: string;
  code: string;
  description?: string;
  discountType: PromoDiscountType;
  discountValue: number;
  appliesTo: PromoScope;
  maxRedemptions: number;
  perUserLimit?: number;
  expiresAt?: string;
  minPurchaseCents?: number;
  maxDiscountCents?: number;
  targetItems?: string[];
}): Promise<PromoCode> {
  const normalizedCode = params.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 64);
  const path = `promoCodes/${normalizedCode}`;
  try {
    const cleanExpires = params.expiresAt?.trim().slice(0, 32) || '';
    const cleanTargetItems = Array.isArray(params.targetItems)
      ? params.targetItems
          .map((item) => String(item ?? '').trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 20)
      : [];
    const payload = {
      ownerUid: params.ownerUid,
      code: normalizedCode,
      ...(params.description?.trim() ? { description: params.description.trim().slice(0, 200) } : {}),
      discountType: params.discountType,
      discountValue:
        params.discountType === 'free'
          ? 100
          : params.discountType === 'percent'
          ? Math.min(100, Math.max(1, Math.round(params.discountValue)))
          : Math.max(0, Math.round(params.discountValue)),
      appliesTo: params.appliesTo,
      active: true,
      redemptionCount: 0,
      maxRedemptions: Math.max(0, Math.round(params.maxRedemptions)),
      perUserLimit: Math.min(1000, Math.max(0, Math.round(params.perUserLimit ?? 1))),
      ...(cleanExpires ? { expiresAt: cleanExpires } : {}),
      minPurchaseCents: Math.max(0, Math.round(params.minPurchaseCents ?? 0)),
      maxDiscountCents: Math.max(0, Math.round(params.maxDiscountCents ?? 0)),
      ...(cleanTargetItems.length > 0 ? { targetItems: cleanTargetItems } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'promoCodes', normalizedCode), payload);
    return { id: normalizedCode, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function togglePromoCodeActive(codeId: string, active: boolean): Promise<void> {
  const path = `promoCodes/${codeId}`;
  try {
    await updateDoc(doc(db, 'promoCodes', codeId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getUserPromoRedemptionCount(promoId: string, uid: string): Promise<number> {
  const path = `promoCodes/${promoId}/userRedemptions/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'promoCodes', promoId, 'userRedemptions', uid));
    if (!snap.exists()) return 0;
    const data = snap.data() as { count?: number };
    return Number(data.count ?? 0);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function validatePromoForUser(params: {
  promo: PromoCode;
  uid: string;
  scope: 'plans' | 'route_charges';
  subtotalCents?: number;
}): Promise<string | null> {
  const { promo, uid, scope, subtotalCents } = params;
  if (!promo.active) {
    return 'This promo code is currently paused.';
  }
  if (promo.expiresAt) {
    const expiryEnd = new Date(`${promo.expiresAt}T23:59:59`);
    if (!Number.isNaN(expiryEnd.getTime()) && expiryEnd.getTime() < Date.now()) {
      return `This promo code expired on ${promo.expiresAt}.`;
    }
  }
  if (promo.maxRedemptions > 0 && promo.redemptionCount >= promo.maxRedemptions) {
    return 'This promo code has reached its total usage limit.';
  }
  if (promo.appliesTo !== 'all' && promo.appliesTo !== scope) {
    return scope === 'plans'
      ? 'This code only applies to route charges, not plans.'
      : 'This promo is only valid for workspace plans.';
  }
  if (
    typeof subtotalCents === 'number' &&
    promo.minPurchaseCents &&
    promo.minPurchaseCents > 0 &&
    subtotalCents < promo.minPurchaseCents
  ) {
    return `Minimum amount of $${(promo.minPurchaseCents / 100).toFixed(2)} required for this code.`;
  }
  const perUserLimit = promo.perUserLimit ?? 1;
  if (perUserLimit > 0) {
    const usedByUser = await getUserPromoRedemptionCount(promo.id, uid);
    if (usedByUser >= perUserLimit) {
      return `Code limit reached: you can use ${promo.code} at most ${perUserLimit} time${perUserLimit === 1 ? '' : 's'} per account.`;
    }
  }
  return null;
}

export async function incrementPromoRedemption(promo: PromoCode, uid: string): Promise<void> {
  const path = `promoCodes/${promo.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'promoCodes', promo.id), {
      redemptionCount: promo.redemptionCount + 1,
      updatedAt: serverTimestamp(),
    });
    const userRef = doc(db, 'promoCodes', promo.id, 'userRedemptions', uid);
    const userSnap = await getDoc(userRef);
    const prevCount = userSnap.exists() ? Number((userSnap.data() as { count?: number }).count ?? 0) : 0;
    if (userSnap.exists()) {
      batch.update(userRef, {
        count: prevCount + 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(userRef, {
        uid,
        promoId: promo.id,
        count: 1,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePromoCode(codeId: string): Promise<void> {
  const path = `promoCodes/${codeId}`;
  try {
    await deleteDoc(doc(db, 'promoCodes', codeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Check-In Reports ---

export async function loadCheckInReports(
  ownerUid: string,
  isVolunteerOnly: boolean
): Promise<CheckInReport[]> {
  const path = 'checkins';
  try {
    const q = query(
      collection(db, 'checkins'),
      where(isVolunteerOnly ? 'volunteerUid' : 'ownerUid', '==', ownerUid),
      orderBy('checkedInAt', 'desc'),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CheckInReport, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllCheckInReportsAdmin(): Promise<CheckInReport[]> {
  const path = 'checkins';
  try {
    const snap = await getDocs(query(collection(db, 'checkins'), orderBy('checkedInAt', 'desc'), limit(300)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CheckInReport, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateCheckInReportAdmin(
  checkinId: string,
  updates: {
    outcome?: CheckInOutcome;
    personStatus?: string;
    accessTag?: AccessDetailTag;
    gateCode?: string;
    note?: string;
  }
): Promise<void> {
  const path = `checkins/${checkinId}`;
  try {
    const payload: Record<string, unknown> = {};
    if (updates.outcome) payload.outcome = updates.outcome;
    if (typeof updates.personStatus === 'string') {
      payload.personStatus = updates.personStatus.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
    }
    if (updates.accessTag) payload.accessTag = updates.accessTag;
    if (typeof updates.gateCode === 'string') {
      payload.gateCode = updates.gateCode.trim().slice(0, SCHEMA_LIMITS.GATE_CODE_MAX);
    }
    if (typeof updates.note === 'string') {
      payload.note = updates.note.trim().slice(0, SCHEMA_LIMITS.NOTE_MAX);
    }
    await updateDoc(doc(db, 'checkins', checkinId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCheckInReportAdmin(checkinId: string): Promise<void> {
  const path = `checkins/${checkinId}`;
  try {
    await deleteDoc(doc(db, 'checkins', checkinId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Activity History Logs ---

export async function recordActivityLog(params: {
  ownerUid: string;
  actorUid: string;
  actorEmail?: string;
  actorName: string;
  action: string;
  entityType: ActivityEntityType;
  entityId?: string;
  entityLabel: string;
  details?: string;
}): Promise<ActivityLog | null> {
  const id = newId('log');
  const path = `activityLogs/${id}`;
  try {
    const payload = {
      ownerUid: params.ownerUid,
      actorUid: params.actorUid,
      ...(params.actorEmail ? { actorEmail: params.actorEmail.slice(0, SCHEMA_LIMITS.EMAIL_MAX) } : {}),
      actorName: (params.actorName || 'User').slice(0, SCHEMA_LIMITS.NAME_MAX),
      action: params.action.slice(0, 80),
      entityType: params.entityType,
      ...(params.entityId ? { entityId: params.entityId.slice(0, 128) } : {}),
      entityLabel: params.entityLabel.slice(0, 160) || 'Record',
      ...(params.details?.trim() ? { details: params.details.trim().slice(0, 400) } : {}),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'activityLogs', id), payload);
    return { id, ...payload, createdAt: new Date().toISOString() };
  } catch (error) {
    console.warn('Activity log write skipped:', error);
    return null;
  }
}

export async function loadActivityLogs(uid: string, isAdmin: boolean): Promise<ActivityLog[]> {
  const path = 'activityLogs';
  try {
    const q = isAdmin
      ? query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(250))
      : query(
          collection(db, 'activityLogs'),
          where('ownerUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(150)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteActivityLog(logId: string): Promise<void> {
  const path = `activityLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'activityLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
