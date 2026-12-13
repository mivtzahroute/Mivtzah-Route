export type UserRole = 'admin' | 'shliach' | 'volunteer';
export type PlanTier = 'starter' | 'growth' | 'pro_plus' | 'enterprise';
export type TravelMode = 'DRIVING' | 'BICYCLING' | 'WALKING';
export type RouteStatus = 'draft' | 'active' | 'completed';
export type ChargeStatus = 'pending' | 'paid' | 'void';
export type VehicleType = 'Sedan' | 'Cargo Van' | 'Bicycle' | 'On Foot';
export type CheckInOutcome = 'completed' | 'left_by_door' | 'come_back' | 'moved';
export type AccessDetailTag = 'none' | 'locked_gate' | 'backhouse' | 'buzzer' | 'moved';
export type ProjectFieldInputType = 'text' | 'number' | 'boolean' | 'select';
export type PromoDiscountType = 'free' | 'percent' | 'fixed_cents';
export type PromoScope = 'all' | 'plans' | 'route_charges';
export type AnnouncementTone = 'info' | 'success' | 'warning';

export interface ProjectFieldDefinition {
  id: string;
  label: string;
  type: ProjectFieldInputType;
  options?: string[];
}

export interface ProjectTypePreset {
  id: string;
  name: string;
  description?: string;
  customFields: ProjectFieldDefinition[];
  personStatuses: string[];
  ownerUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const CHECK_IN_OUTCOME_LABELS: Record<CheckInOutcome, string> = {
  completed: 'Delivered / Completed',
  left_by_door: 'Left by Door',
  come_back: 'Come Back Later',
  moved: 'Moved / Wrong Address',
};

export const ACCESS_TAG_LABELS: Record<AccessDetailTag, string> = {
  none: 'Standard Access',
  locked_gate: 'Locked Gate',
  backhouse: 'Backhouse / Rear Unit',
  buzzer: 'Buzzer / Call Box',
  moved: 'Moved (Notify Reports)',
};

export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  NAME_MAX: 120,
  TITLE_MAX: 140,
  EMAIL_MAX: 254,
  PHONE_MAX: 40,
  ADDRESS_MAX: 300,
  DESC_MAX: 400,
  NOTES_MAX: 500,
  NOTE_MAX: 400,
  GATE_CODE_MAX: 64,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
} as const;

export type SubscriptionStatus = 'none' | 'active' | 'canceled';
export type BillingCycle = 'monthly' | 'annual';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  plan: PlanTier;
  baseFeeCents: number;
  ratePerMileCents: number;
  ratePerStopCents: number;
  compedAccess?: boolean;
  compedReason?: string;
  extraProjects?: number;
  extraStopsPerRoute?: number;
  extraVolunteers?: number;
  accountCheckInFields?: ProjectFieldDefinition[];
  subscriptionStatus?: SubscriptionStatus;
  subscriptionId?: string;
  subscriptionMode?: 'stripe' | 'google_pay' | 'sandbox';
  subscriptionMonthlyCents?: number;
  subscriptionRenewalDate?: string;
  subscriptionCanceledAt?: string;
  billingCycle?: BillingCycle;
  paymentMethodBrand?: string;
  paymentMethodLast4?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserSession {
  uid: string;
  sessionId: string;
  deviceLabel: string;
  updatedAt?: unknown;
}

export interface PlanOverrideConfig {
  name?: string;
  maxProjectsNum?: number | null;
  maxStopsPerRouteNum?: number | null;
  maxVolunteersNum?: number | null;
}

export interface ItemDiscountConfig {
  type: 'percent' | 'fixed';
  value: number;
  label?: string;
  active: boolean;
}

export interface WorkspaceSettings {
  brandTitle: string;
  defaultServiceMinutes: number;
  defaultTravelMode: TravelMode;
  freeOutreachMode: boolean;
  allowVolunteerStatusEdits: boolean;
  announcementEnabled?: boolean;
  announcementText?: string;
  announcementTone?: AnnouncementTone;
  textOverrides?: Record<string, string>;
  priceOverrides?: Record<string, number>;
  planOverrides?: Record<string, PlanOverrideConfig>;
  itemDiscounts?: Record<string, ItemDiscountConfig>;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface PromoUserRedemption {
  uid: string;
  promoId: string;
  count: number;
  updatedAt?: unknown;
}

export type ActivityEntityType =
  | 'project'
  | 'route'
  | 'stop'
  | 'contact'
  | 'list'
  | 'volunteer'
  | 'charge'
  | 'promo'
  | 'account'
  | 'settings'
  | 'checkin';

export interface ActivityLog {
  id: string;
  ownerUid: string;
  actorUid: string;
  actorEmail?: string;
  actorName: string;
  action: string;
  entityType: ActivityEntityType;
  entityId?: string;
  entityLabel: string;
  details?: string;
  createdAt?: unknown;
}

export interface Project {
  id: string;
  ownerUid: string;
  name: string;
  description?: string;
  projectTypeId?: string;
  projectTypeName?: string;
  customFields?: ProjectFieldDefinition[];
  personStatuses?: string[];
  contactIds?: string[];
  status: 'active' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectAssignedAddress {
  id: string; // dedupeKey
  projectId: string;
  ownerUid: string;
  routeId: string;
  routeTitle: string;
  normalizedAddress: string;
  createdAt?: unknown;
}

export interface ContactList {
  id: string;
  ownerUid: string;
  name: string;
  description?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedAddress {
  id: string;
  ownerUid: string;
  listId: string;
  label: string;
  formattedAddress: string;
  normalizedKey: string;
  lat: number;
  lng: number;
  placeId?: string;
  contactName?: string;
  phone?: string;
  notes?: string;
  accessTag?: AccessDetailTag;
  gateCode?: string;
  personStatus?: string;
  customFieldValues?: Record<string, string>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoutePlan {
  id: string;
  ownerUid: string;
  projectId: string;
  title: string;
  areaLabel?: string;
  status: RouteStatus;
  travelMode: TravelMode;
  assignedVolunteerId?: string;
  assignedVolunteerName?: string;
  assignedVolunteerEmail?: string;
  distanceMeters: number;
  durationSeconds: number;
  estimatedChargeCents: number;
  stopsCount: number;
  checkedInCount: number;
  customCheckInFields?: ProjectFieldDefinition[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RouteStop {
  id: string;
  routeId: string;
  projectId: string;
  dedupeKey: string;
  ownerUid: string;
  sequenceIndex: number;
  label: string;
  address: string;
  contactName?: string;
  lat: number;
  lng: number;
  placeId?: string;
  checkedIn: boolean;
  checkedInAt?: string;
  checkedInByUid?: string;
  checkedInByName?: string;
  checkInNote?: string;
  checkInOutcome?: CheckInOutcome;
  personStatus?: string;
  customFieldValues?: Record<string, string>;
  accessTag?: AccessDetailTag;
  gateCode?: string;
  serviceMinutes?: number;
  stopFeeCents: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Volunteer {
  id: string;
  ownerUid: string;
  name: string;
  email: string;
  phone?: string;
  vehicleType: VehicleType;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BillingCharge {
  id: string;
  ownerUid: string;
  projectId: string;
  routeId: string;
  routeTitle: string;
  clientName: string;
  clientEmail: string;
  amountCents: number;
  baseFeeCents: number;
  mileageFeeCents: number;
  stopFeeCents: number;
  status: ChargeStatus;
  paymentReference?: string;
  isComped?: boolean;
  promoCode?: string;
  discountCents?: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PromoCode {
  id: string;
  ownerUid: string;
  code: string;
  description?: string;
  discountType: PromoDiscountType;
  discountValue: number;
  appliesTo: PromoScope;
  active: boolean;
  redemptionCount: number;
  maxRedemptions: number;
  perUserLimit?: number;
  expiresAt?: string;
  minPurchaseCents?: number;
  maxDiscountCents?: number;
  targetItems?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CheckInReport {
  id: string;
  ownerUid: string;
  projectId: string;
  routeId: string;
  routeTitle: string;
  stopId: string;
  stopLabel: string;
  stopAddress: string;
  volunteerUid: string;
  volunteerName: string;
  volunteerEmail?: string;
  outcome?: CheckInOutcome;
  personStatus?: string;
  customFieldValues?: Record<string, string>;
  accessTag?: AccessDetailTag;
  gateCode?: string;
  note?: string;
  lat: number;
  lng: number;
  checkedInAt?: unknown;
}

export interface PricingTier {
  id: PlanTier;
  name: string;
  tagline: string;
  audience: string;
  monthlyPriceUsd: number;
  maxProjectsNum: number | null;
  maxStopsPerRouteNum: number | null;
  maxVolunteersNum: number | null;
  maxProjects: string;
  maxStopsPerRoute: string;
  includedVolunteers: string;
  billingFeatures: string;
  supportSla: string;
  additionsHeading?: string;
  additions?: string[];
  accentColor: 'slate' | 'sky' | 'indigo' | 'amber';
}

export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'starter',
    name: 'Starters',
    tagline: 'Starter Outreach',
    audience: 'For solo volunteers & small local runs',
    monthlyPriceUsd: 0,
    maxProjectsNum: 1,
    maxStopsPerRouteNum: 20,
    maxVolunteersNum: 3,
    maxProjects: '1 project',
    maxStopsPerRoute: '20 stops per route',
    includedVolunteers: '3 volunteers',
    billingFeatures: 'All features included: No-Doubles, Optimizer, Auto-Divide, Custom Fields & Fleet Dispatch',
    supportSla: 'Standard email support',
    additionsHeading: 'All features included:',
    additions: [
      'No-Doubles & Built-In Directions',
      'Fastest Optimizer, Auto-Divide & Custom Fields',
      'Fleet Dispatch & Onboarding',
    ],
    accentColor: 'slate',
  },
  {
    id: 'growth',
    name: 'Small Community',
    tagline: 'Team Dispatch',
    audience: 'For active community teams & holiday drives',
    monthlyPriceUsd: 19,
    maxProjectsNum: 5,
    maxStopsPerRouteNum: 100,
    maxVolunteersNum: 10,
    maxProjects: '5 projects',
    maxStopsPerRoute: '100 stops per route',
    includedVolunteers: '10 volunteers',
    billingFeatures: 'All features included with higher limits & priority support',
    supportSla: 'Priority email support',
    additionsHeading: 'All features included, plus:',
    additions: [
      'Up to 5 projects & 100 stops/route',
      'Up to 10 volunteers',
      'Priority email support',
    ],
    accentColor: 'sky',
  },
  {
    id: 'pro_plus',
    name: 'Average Community',
    tagline: 'Regional Scale',
    audience: 'For busy centers & multi-neighborhood routes',
    monthlyPriceUsd: 39,
    maxProjectsNum: 25,
    maxStopsPerRouteNum: 250,
    maxVolunteersNum: 35,
    maxProjects: '25 projects',
    maxStopsPerRoute: '250 stops per route',
    includedVolunteers: '35 volunteers',
    billingFeatures: 'All features included with regional scale & same-day support',
    supportSla: 'Same-day dispatch support',
    additionsHeading: 'All features included, plus:',
    additions: [
      'Up to 25 projects & 250 stops/route',
      'Up to 35 volunteers',
      'Same-day dispatch support',
    ],
    accentColor: 'indigo',
  },
  {
    id: 'enterprise',
    name: 'Large Community',
    tagline: 'Unlimited Everything',
    audience: 'For regional fleets & full-scale centers',
    monthlyPriceUsd: 79,
    maxProjectsNum: null,
    maxStopsPerRouteNum: null,
    maxVolunteersNum: null,
    maxProjects: 'Unlimited projects',
    maxStopsPerRoute: 'Unlimited stops per route',
    includedVolunteers: 'Unlimited volunteers',
    billingFeatures: 'All features included with unlimited scale & SLA',
    supportSla: 'Dedicated onboarding & SLA',
    additionsHeading: 'All features included, plus:',
    additions: [
      'Unlimited stops, projects & volunteers',
      'Multi-center fleet dispatch',
      'Dedicated onboarding & SLA',
    ],
    accentColor: 'amber',
  },
];

export interface UpgradeAddonOption {
  id: string;
  category: 'stops' | 'volunteers' | 'projects';
  label: string;
  amount: number;
  monthlyPriceUsd: number;
  description: string;
}

export const UNLIMITED_STOPS_ADDON = 5000;
export const UNLIMITED_VOLUNTEERS_ADDON = 5000;
export const UNLIMITED_PROJECTS_ADDON = 500;

export interface AddonTierChoice {
  amount: number;
  label: string;
  defaultPriceUsd: number;
  priceKey: string;
  isUnlimited?: boolean;
}

export const STOPS_ADDON_CHOICES: AddonTierChoice[] = [
  { amount: 0, label: 'None', defaultPriceUsd: 0, priceKey: 'addon_stops_0_price' },
  { amount: 100, label: '+100', defaultPriceUsd: 5, priceKey: 'addon_stops_100_price' },
  { amount: 500, label: '+500', defaultPriceUsd: 15, priceKey: 'addon_stops_500_price' },
  {
    amount: UNLIMITED_STOPS_ADDON,
    label: 'Unlimited',
    defaultPriceUsd: 30,
    priceKey: 'addon_stops_unlimited_price',
    isUnlimited: true,
  },
];

export const VOLUNTEERS_ADDON_CHOICES: AddonTierChoice[] = [
  { amount: 0, label: 'None', defaultPriceUsd: 0, priceKey: 'addon_volunteers_0_price' },
  { amount: 25, label: '+25', defaultPriceUsd: 5, priceKey: 'addon_volunteers_25_price' },
  { amount: 100, label: '+100', defaultPriceUsd: 15, priceKey: 'addon_volunteers_100_price' },
  {
    amount: UNLIMITED_VOLUNTEERS_ADDON,
    label: 'Unlimited',
    defaultPriceUsd: 30,
    priceKey: 'addon_volunteers_unlimited_price',
    isUnlimited: true,
  },
];

export const PROJECTS_ADDON_CHOICES: AddonTierChoice[] = [
  { amount: 0, label: 'None', defaultPriceUsd: 0, priceKey: 'addon_projects_0_price' },
  { amount: 10, label: '+10', defaultPriceUsd: 5, priceKey: 'addon_projects_10_price' },
  { amount: 50, label: '+50', defaultPriceUsd: 15, priceKey: 'addon_projects_50_price' },
  {
    amount: UNLIMITED_PROJECTS_ADDON,
    label: 'Unlimited',
    defaultPriceUsd: 30,
    priceKey: 'addon_projects_unlimited_price',
    isUnlimited: true,
  },
];

export const UPGRADE_ADDONS: UpgradeAddonOption[] = [
  {
    id: 'stops_100',
    category: 'stops',
    label: '+100 Stops / Route',
    amount: 100,
    monthlyPriceUsd: 5,
    description: 'Expand maximum stops allowed on every route by 100.',
  },
  {
    id: 'stops_500',
    category: 'stops',
    label: '+500 Stops / Route',
    amount: 500,
    monthlyPriceUsd: 15,
    description: 'High-volume routes for large community drives.',
  },
  {
    id: 'stops_unlimited',
    category: 'stops',
    label: 'Unlimited Stops / Route',
    amount: UNLIMITED_STOPS_ADDON,
    monthlyPriceUsd: 30,
    description: 'Remove stop caps on every route across your workspace.',
  },
  {
    id: 'volunteers_25',
    category: 'volunteers',
    label: '+25 Volunteers',
    amount: 25,
    monthlyPriceUsd: 5,
    description: 'Add 25 more active drivers or field volunteers.',
  },
  {
    id: 'volunteers_100',
    category: 'volunteers',
    label: '+100 Volunteers',
    amount: 100,
    monthlyPriceUsd: 15,
    description: 'Scale dispatch capacity for city-wide outreach teams.',
  },
  {
    id: 'volunteers_unlimited',
    category: 'volunteers',
    label: 'Unlimited Volunteers',
    amount: UNLIMITED_VOLUNTEERS_ADDON,
    monthlyPriceUsd: 30,
    description: 'Add unlimited drivers and field volunteers.',
  },
  {
    id: 'projects_10',
    category: 'projects',
    label: '+10 Projects',
    amount: 10,
    monthlyPriceUsd: 5,
    description: 'Run 10 extra concurrent Mivtzah or delivery campaigns.',
  },
  {
    id: 'projects_50',
    category: 'projects',
    label: '+50 Projects',
    amount: 50,
    monthlyPriceUsd: 15,
    description: 'Run 50 extra concurrent campaigns across neighborhoods.',
  },
  {
    id: 'projects_unlimited',
    category: 'projects',
    label: 'Unlimited Projects',
    amount: UNLIMITED_PROJECTS_ADDON,
    monthlyPriceUsd: 30,
    description: 'Create unlimited projects without upgrading tiers.',
  },
];

export interface DiscountableItemMeta {
  key: string;
  label: string;
  group: 'plan' | 'stops' | 'volunteers' | 'projects';
  defaultPriceUsd: number;
}

export const DISCOUNTABLE_ITEMS: DiscountableItemMeta[] = [
  ...PRICING_TIERS.map((t) => ({
    key: `tier_price_${t.id}`,
    label: `${t.name} Plan`,
    group: 'plan' as const,
    defaultPriceUsd: t.monthlyPriceUsd,
  })),
  ...STOPS_ADDON_CHOICES.filter((c) => c.amount > 0).map((c) => ({
    key: c.priceKey,
    label: `Extra Stops (${c.label})`,
    group: 'stops' as const,
    defaultPriceUsd: c.defaultPriceUsd,
  })),
  ...VOLUNTEERS_ADDON_CHOICES.filter((c) => c.amount > 0).map((c) => ({
    key: c.priceKey,
    label: `Extra Volunteers (${c.label})`,
    group: 'volunteers' as const,
    defaultPriceUsd: c.defaultPriceUsd,
  })),
  ...PROJECTS_ADDON_CHOICES.filter((c) => c.amount > 0).map((c) => ({
    key: c.priceKey,
    label: `Extra Projects (${c.label})`,
    group: 'projects' as const,
    defaultPriceUsd: c.defaultPriceUsd,
  })),
];

export function applyItemDiscountUsd(
  baseUsd: number,
  itemKey: string,
  itemDiscounts?: Record<string, ItemDiscountConfig>
): {
  originalUsd: number;
  finalUsd: number;
  discountUsd: number;
  discount: ItemDiscountConfig | null;
  badgeText: string;
} {
  const safeBase = Math.max(0, Math.round(baseUsd * 100) / 100);
  const disc = itemDiscounts?.[itemKey];
  if (!disc || !disc.active || safeBase <= 0 || !Number.isFinite(disc.value) || disc.value <= 0) {
    return {
      originalUsd: safeBase,
      finalUsd: safeBase,
      discountUsd: 0,
      discount: null,
      badgeText: '',
    };
  }
  let discountUsd = 0;
  let badgeText = disc.label?.trim() || '';
  if (disc.type === 'percent') {
    const pct = Math.min(100, Math.max(0, disc.value));
    discountUsd = Math.round(((safeBase * pct) / 100) * 100) / 100;
    if (!badgeText) badgeText = `${pct % 1 === 0 ? pct.toFixed(0) : pct}% OFF`;
  } else {
    const off = Math.max(0, disc.value);
    discountUsd = Math.min(safeBase, Math.round(off * 100) / 100);
    if (!badgeText) badgeText = `$${off % 1 === 0 ? off.toFixed(0) : off.toFixed(2)} OFF`;
  }
  const finalUsd = Math.max(0, Math.round((safeBase - discountUsd) * 100) / 100);
  return {
    originalUsd: safeBase,
    finalUsd,
    discountUsd,
    discount: disc,
    badgeText,
  };
}

export function resolvePricingTier(
  tier: PricingTier,
  planOverrides?: Record<string, PlanOverrideConfig>,
  priceOverrides?: Record<string, number>
): PricingTier {
  const ov = planOverrides?.[tier.id];
  const priceKey = `tier_price_${tier.id}`;
  const monthlyPriceUsd =
    typeof priceOverrides?.[priceKey] === 'number'
      ? Math.max(0, priceOverrides[priceKey])
      : tier.monthlyPriceUsd;

  const name = ov?.name?.trim() || tier.name;
  const maxProjectsNum =
    ov && 'maxProjectsNum' in ov
      ? ov.maxProjectsNum === null
        ? null
        : Math.max(1, Math.round(Number(ov.maxProjectsNum) || 1))
      : tier.maxProjectsNum;
  const maxStopsPerRouteNum =
    ov && 'maxStopsPerRouteNum' in ov
      ? ov.maxStopsPerRouteNum === null
        ? null
        : Math.max(1, Math.round(Number(ov.maxStopsPerRouteNum) || 1))
      : tier.maxStopsPerRouteNum;
  const maxVolunteersNum =
    ov && 'maxVolunteersNum' in ov
      ? ov.maxVolunteersNum === null
        ? null
        : Math.max(1, Math.round(Number(ov.maxVolunteersNum) || 1))
      : tier.maxVolunteersNum;

  return {
    ...tier,
    name,
    monthlyPriceUsd,
    maxProjectsNum,
    maxStopsPerRouteNum,
    maxVolunteersNum,
    maxProjects:
      maxProjectsNum === null
        ? 'Unlimited projects'
        : `${maxProjectsNum} ${maxProjectsNum === 1 ? 'project' : 'projects'}`,
    maxStopsPerRoute:
      maxStopsPerRouteNum === null
        ? 'Unlimited stops per route'
        : `${maxStopsPerRouteNum} stops per route`,
    includedVolunteers:
      maxVolunteersNum === null
        ? 'Unlimited volunteers'
        : `${maxVolunteersNum} ${maxVolunteersNum === 1 ? 'volunteer' : 'volunteers'}`,
  };
}

export function getResolvedPricingTiers(
  planOverrides?: Record<string, PlanOverrideConfig>,
  priceOverrides?: Record<string, number>
): PricingTier[] {
  return PRICING_TIERS.map((t) => resolvePricingTier(t, planOverrides, priceOverrides));
}

export function resolveAddonPriceUsd(
  amount: number,
  choices: AddonTierChoice[],
  priceLookup?: (key: string, fallback: number) => number,
  itemDiscounts?: Record<string, ItemDiscountConfig>
): number {
  if (!amount || amount <= 0) return 0;
  const exact = choices.find((c) => c.amount === amount);
  const matched =
    exact ||
    [...choices.filter((c) => c.amount > 0)].reverse().find((c) => amount >= c.amount) ||
    choices.find((c) => c.amount > 0);
  if (!matched) return 0;
  const baseUsd = priceLookup
    ? priceLookup(matched.priceKey, matched.defaultPriceUsd)
    : matched.defaultPriceUsd;
  return applyItemDiscountUsd(baseUsd, matched.priceKey, itemDiscounts).finalUsd;
}

export function calculateAddonMonthlyUsd(
  addons?: {
    extraProjects?: number;
    extraStopsPerRoute?: number;
    extraVolunteers?: number;
  },
  priceLookup?: (key: string, fallback: number) => number,
  itemDiscounts?: Record<string, ItemDiscountConfig>
): number {
  const stopsCost = resolveAddonPriceUsd(
    addons?.extraStopsPerRoute ?? 0,
    STOPS_ADDON_CHOICES,
    priceLookup,
    itemDiscounts
  );
  const volCost = resolveAddonPriceUsd(
    addons?.extraVolunteers ?? 0,
    VOLUNTEERS_ADDON_CHOICES,
    priceLookup,
    itemDiscounts
  );
  const projCost = resolveAddonPriceUsd(
    addons?.extraProjects ?? 0,
    PROJECTS_ADDON_CHOICES,
    priceLookup,
    itemDiscounts
  );
  return Math.max(0, Math.round((stopsCost + volCost + projCost) * 100) / 100);
}

export function getPlanLimits(
  plan: PlanTier | undefined,
  compedAccess?: boolean,
  addons?: {
    extraProjects?: number;
    extraStopsPerRoute?: number;
    extraVolunteers?: number;
  },
  planOverrides?: Record<string, PlanOverrideConfig>
): PricingTier {
  if (compedAccess) {
    return resolvePricingTier(PRICING_TIERS[3], planOverrides);
  }
  const rawBase = PRICING_TIERS.find((t) => t.id === plan) ?? PRICING_TIERS[0];
  const base = resolvePricingTier(rawBase, planOverrides);

  const extraProjects = Math.max(0, addons?.extraProjects ?? 0);
  const extraStops = Math.max(0, addons?.extraStopsPerRoute ?? 0);
  const extraVolunteers = Math.max(0, addons?.extraVolunteers ?? 0);

  const maxProjectsNum =
    base.maxProjectsNum === null || extraProjects >= UNLIMITED_PROJECTS_ADDON
      ? null
      : base.maxProjectsNum + extraProjects;
  const maxStopsPerRouteNum =
    base.maxStopsPerRouteNum === null || extraStops >= UNLIMITED_STOPS_ADDON
      ? null
      : base.maxStopsPerRouteNum + extraStops;
  const maxVolunteersNum =
    base.maxVolunteersNum === null || extraVolunteers >= UNLIMITED_VOLUNTEERS_ADDON
      ? null
      : base.maxVolunteersNum + extraVolunteers;

  return {
    ...base,
    maxProjectsNum,
    maxStopsPerRouteNum,
    maxVolunteersNum,
    maxProjects:
      maxProjectsNum === null
        ? 'Unlimited projects'
        : `${maxProjectsNum} ${maxProjectsNum === 1 ? 'project' : 'projects'}`,
    maxStopsPerRoute:
      maxStopsPerRouteNum === null
        ? 'Unlimited stops per route'
        : `${maxStopsPerRouteNum} stops per route`,
    includedVolunteers:
      maxVolunteersNum === null
        ? 'Unlimited volunteers'
        : `${maxVolunteersNum} ${maxVolunteersNum === 1 ? 'volunteer' : 'volunteers'}`,
  };
}
