import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  applyItemDiscountUsd,
  BillingCycle,
  calculateAddonMonthlyUsd,
  getPlanLimits,
  getResolvedPricingTiers,
  ItemDiscountConfig,
  PlanOverrideConfig,
  PlanTier,
  PROJECTS_ADDON_CHOICES,
  PromoCode,
  RoutePlan,
  STOPS_ADDON_CHOICES,
  UserProfile,
  VOLUNTEERS_ADDON_CHOICES,
  WorkspaceSettings,
} from '../types/app';
import { auth } from '../lib/firebase';
import {
  buildGooglePayPaymentDataRequest,
  buildIsReadyToPayRequest,
  createGooglePaymentsClient,
  GooglePayRuntimeConfig,
  waitForGooglePaySdk,
} from '../lib/googlePay';
import {
  SquareCardInstance,
  SquareRuntimeConfig,
  waitForSquareSdk,
} from '../lib/squarePay';
import { EditablePrice, EditableText, useAdminEdit } from './AdminEditable';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  Loader2,
  LogOut,
  X,
  XCircle,
} from 'lucide-react';

export interface PricingDefaultsUpdatePayload {
  plan: PlanTier;
  billingCycle?: BillingCycle;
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
  paymentMethodBrand?: string;
  paymentMethodLast4?: string;
}

interface PricingBillingViewProps {
  profile: UserProfile | null;
  routes: RoutePlan[];
  projectsCount: number;
  volunteersCount: number;
  savedContactsCount: number;
  workspaceSettings: WorkspaceSettings;
  isAdminView: boolean;
  activeSection: 'account' | 'plans';
  onChangeSection: (section: 'account' | 'plans') => void;
  onSignOut: () => void;
  onSavePricingDefaults: (updates: PricingDefaultsUpdatePayload) => Promise<void>;
  onSavePricingConfig?: (updates: {
    priceOverrides: Record<string, number>;
    planOverrides: Record<string, PlanOverrideConfig>;
    itemDiscounts: Record<string, ItemDiscountConfig>;
  }) => Promise<void>;
  onLookupPromoCode: (code: string) => Promise<PromoCode | null>;
  onValidatePromoCode: (
    promo: PromoCode,
    scope: 'plans' | 'route_charges',
    subtotalCents: number
  ) => Promise<string | null>;
  onRedeemPromoCode: (promo: PromoCode) => Promise<void>;
}

function GooglePayBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-900 shadow-xs border border-slate-200">
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
      <span>Pay</span>
    </span>
  );
}

function pctBar(used: number, max: number | null): number {
  if (max === null || max <= 0) return 15;
  return Math.min(100, Math.round((used / max) * 100));
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtUsd(usd: number): string {
  return usd % 1 === 0 ? `$${usd.toFixed(0)}` : `$${usd.toFixed(2)}`;
}

function detectCardNetwork(digits: string): 'VISA' | 'MASTERCARD' | 'AMEX' | 'DISCOVER' | 'CARD' {
  if (/^4/.test(digits)) return 'VISA';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'MASTERCARD';
  if (/^3[47]/.test(digits)) return 'AMEX';
  if (/^(6011|65|64[4-9])/.test(digits)) return 'DISCOVER';
  return 'CARD';
}

function formatCardNumberInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiryInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function passesLuhnCheck(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function PricingBillingView({
  profile,
  routes,
  projectsCount,
  volunteersCount,
  savedContactsCount,
  workspaceSettings,
  isAdminView,
  activeSection,
  onChangeSection,
  onSignOut,
  onSavePricingDefaults,
  onSavePricingConfig,
  onLookupPromoCode,
  onValidatePromoCode,
  onRedeemPromoCode,
}: PricingBillingViewProps) {
  const { isAdmin, editMode, getPrice } = useAdminEdit();

  const [selectedPlan, setSelectedPlan] = useState<PlanTier>(profile?.plan ?? 'starter');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(
    profile?.billingCycle === 'annual' ? 'annual' : 'monthly'
  );
  const [extraProjects, setExtraProjects] = useState<number>(profile?.extraProjects ?? 0);
  const [extraStopsPerRoute, setExtraStopsPerRoute] = useState<number>(
    profile?.extraStopsPerRoute ?? 0
  );
  const [extraVolunteers, setExtraVolunteers] = useState<number>(profile?.extraVolunteers ?? 0);

  const [savingPlan, setSavingPlan] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Billing engine status from server
  const [googlePayConfig, setGooglePayConfig] = useState<GooglePayRuntimeConfig>({
    environment: 'TEST',
    merchantName: 'Mivtzah Routes',
    gateway: 'example',
    gatewayMerchantId: 'exampleGatewayMerchantId',
  });
  const [squareConfig, setSquareConfig] = useState<SquareRuntimeConfig>({
    configured: false,
    environment: 'sandbox',
  });

  // Google Pay & Card checkout modal state
  const [checkoutModalPlan, setCheckoutModalPlan] = useState<PlanTier | null>(null);
  const [gpayReadyState, setGpayReadyState] = useState<'checking' | 'ready' | 'unavailable'>('checking');
  const [gpayError, setGpayError] = useState<string | null>(null);
  const [payingNow, setPayingNow] = useState(false);
  const gpayButtonHostRef = useRef<HTMLDivElement | null>(null);

  // Square Web Payments state (used automatically when SQUARE_* Secrets are set)
  const squareCardRef = useRef<SquareCardInstance | null>(null);
  const [squareCardState, setSquareCardState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [squareGpayReady, setSquareGpayReady] = useState(false);

  // Direct card input state (used when Square Secrets are not configured yet)
  const [cardholderName, setCardholderName] = useState('');
  const [cardNumberInput, setCardNumberInput] = useState('');
  const [cardExpiryInput, setCardExpiryInput] = useState('');
  const [cardCvcInput, setCardCvcInput] = useState('');

  // Cancel subscription modal state
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelingSub, setCancelingSub] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPlan(profile?.plan ?? 'starter');
    setBillingCycle(profile?.billingCycle === 'annual' ? 'annual' : 'monthly');
    setExtraProjects(profile?.extraProjects ?? 0);
    setExtraStopsPerRoute(profile?.extraStopsPerRoute ?? 0);
    setExtraVolunteers(profile?.extraVolunteers ?? 0);
  }, [
    profile?.plan,
    profile?.billingCycle,
    profile?.extraProjects,
    profile?.extraStopsPerRoute,
    profile?.extraVolunteers,
  ]);

  useEffect(() => {
    let active = true;
    fetch('/api/billing/status')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            googlePay?: GooglePayRuntimeConfig;
            square?: SquareRuntimeConfig;
          } | null
        ) => {
          if (!active || !data) return;
          if (data.googlePay) {
            setGooglePayConfig(data.googlePay);
          }
          if (data.square) {
            setSquareConfig(data.square);
          }
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const planOverrides = workspaceSettings.planOverrides;
  const priceOverrides = workspaceSettings.priceOverrides;
  const itemDiscounts = workspaceSettings.itemDiscounts;

  const resolvedTiers = getResolvedPricingTiers(planOverrides, priceOverrides);

  const liveLimits = getPlanLimits(
    selectedPlan,
    profile?.compedAccess,
    {
      extraProjects,
      extraStopsPerRoute,
      extraVolunteers,
    },
    planOverrides
  );

  const highestStopsOnAnyRoute = routes.reduce((m, r) => Math.max(m, r.stopsCount), 0);

  const selectedTierObj =
    resolvedTiers.find((t) => t.id === selectedPlan) ?? resolvedTiers[0];

  const currentProfileTierObj =
    resolvedTiers.find((t) => t.id === (profile?.plan ?? 'starter')) ?? resolvedTiers[0];

  // Calculate plan + add-on pricing including per-item discounts & 20% off annual billing.
  // Note: For Admin preview/testing (`isAdminView`), show real catalog prices so Admin can test payments.
  function computeMonthlyCentsForPlan(
    planId: PlanTier,
    ignoreAdminComp = false,
    cycleOverride?: BillingCycle
  ) {
    const tierObj = resolvedTiers.find((t) => t.id === planId) ?? resolvedTiers[0];
    const treatAsComped = Boolean(profile?.compedAccess) && !ignoreAdminComp && !isAdminView;
    const effectiveCycle: BillingCycle = cycleOverride ?? billingCycle;
    const isAnnual = effectiveCycle === 'annual';

    const planKey = `tier_price_${tierObj.id}`;
    const rawPlanBaseUsd = treatAsComped
      ? 0
      : getPrice(planKey, tierObj.monthlyPriceUsd);
    const planItemDisc = applyItemDiscountUsd(rawPlanBaseUsd, planKey, itemDiscounts);

    const stopsChoice = STOPS_ADDON_CHOICES.find((c) => c.amount === extraStopsPerRoute);
    const volChoice = VOLUNTEERS_ADDON_CHOICES.find((c) => c.amount === extraVolunteers);
    const projChoice = PROJECTS_ADDON_CHOICES.find((c) => c.amount === extraProjects);

    const stopsDisc =
      treatAsComped || !stopsChoice || stopsChoice.amount <= 0
        ? { originalUsd: 0, finalUsd: 0, discountUsd: 0 }
        : applyItemDiscountUsd(
            getPrice(stopsChoice.priceKey, stopsChoice.defaultPriceUsd),
            stopsChoice.priceKey,
            itemDiscounts
          );

    const volDisc =
      treatAsComped || !volChoice || volChoice.amount <= 0
        ? { originalUsd: 0, finalUsd: 0, discountUsd: 0 }
        : applyItemDiscountUsd(
            getPrice(volChoice.priceKey, volChoice.defaultPriceUsd),
            volChoice.priceKey,
            itemDiscounts
          );

    const projDisc =
      treatAsComped || !projChoice || projChoice.amount <= 0
        ? { originalUsd: 0, finalUsd: 0, discountUsd: 0 }
        : applyItemDiscountUsd(
            getPrice(projChoice.priceKey, projChoice.defaultPriceUsd),
            projChoice.priceKey,
            itemDiscounts
          );

    const baseUsd = planItemDisc.finalUsd;
    const addonsUsd = Math.round((stopsDisc.finalUsd + volDisc.finalUsd + projDisc.finalUsd) * 100) / 100;
    const itemDiscountSavingsUsd =
      Math.round(
        (planItemDisc.discountUsd +
          stopsDisc.discountUsd +
          volDisc.discountUsd +
          projDisc.discountUsd) *
          100
      ) / 100;

    const monthlySubtotalCents = Math.round((baseUsd + addonsUsd) * 100);
    const annualFullCents = monthlySubtotalCents * 12;
    const annualDiscountedCents = Math.round(monthlySubtotalCents * 12 * 0.8);
    const annualSavingsUsd = isAnnual
      ? Math.round(((annualFullCents - annualDiscountedCents) / 100) * 100) / 100
      : 0;
    const monthlyEquivalentUsd = Math.round((baseUsd + addonsUsd) * (isAnnual ? 0.8 : 1) * 100) / 100;
    const finalCents = Math.max(0, isAnnual ? annualDiscountedCents : monthlySubtotalCents);

    return {
      tierObj,
      billingCycle: effectiveCycle,
      isAnnual,
      baseUsd,
      originalPlanUsd: planItemDisc.originalUsd,
      addonsUsd,
      itemDiscountSavingsUsd,
      monthlySubtotalCents,
      monthlyEquivalentUsd,
      annualFullUsd: Math.round((annualFullCents / 100) * 100) / 100,
      annualSavingsUsd,
      rawCents: monthlySubtotalCents,
      discountCents: 0,
      finalCents,
    };
  }

  const modalPricing = checkoutModalPlan ? computeMonthlyCentsForPlan(checkoutModalPlan, true) : null;

  const hasActivePaidSubscription =
    !profile?.compedAccess &&
    (profile?.subscriptionStatus === 'active' ||
      (profile?.plan && profile.plan !== 'starter') ||
      (profile?.extraProjects ?? 0) > 0 ||
      (profile?.extraStopsPerRoute ?? 0) > 0 ||
      (profile?.extraVolunteers ?? 0) > 0);

  const canCancelSubscription =
    hasActivePaidSubscription || profile?.subscriptionStatus === 'active';

  const currentPaidBillingUnit = profile?.billingCycle === 'annual' ? '/yr' : '/mo';
  const currentPaidMonthlyCents =
    typeof profile?.subscriptionMonthlyCents === 'number' && profile.subscriptionMonthlyCents > 0
      ? profile.subscriptionMonthlyCents
      : Math.round(
          (applyItemDiscountUsd(
            getPrice(`tier_price_${currentProfileTierObj.id}`, currentProfileTierObj.monthlyPriceUsd),
            `tier_price_${currentProfileTierObj.id}`,
            itemDiscounts
          ).finalUsd +
            calculateAddonMonthlyUsd(
              {
                extraProjects: profile?.extraProjects ?? 0,
                extraStopsPerRoute: profile?.extraStopsPerRoute ?? 0,
                extraVolunteers: profile?.extraVolunteers ?? 0,
              },
              getPrice,
              itemDiscounts
            )) *
            (profile?.billingCycle === 'annual' ? 12 * 0.8 : 1) *
            100
        );

  async function finalizeZeroDollarPlan(planToSave: PlanTier) {
    const tierObj = resolvedTiers.find((t) => t.id === planToSave) ?? resolvedTiers[0];
    setSavingPlan(true);
    setSaveMessage(null);
    setPaymentError(null);
    try {
      const compedAccess = profile?.compedAccess ?? false;
      const compedReason = profile?.compedReason ?? '';

      await onSavePricingDefaults({
        plan: planToSave,
        billingCycle: 'monthly',
        baseFeeCents: 0,
        ratePerMileCents: 0,
        ratePerStopCents: 0,
        compedAccess,
        compedReason,
        extraProjects,
        extraStopsPerRoute,
        extraVolunteers,
        subscriptionStatus: compedAccess ? 'active' : 'none',
        subscriptionMonthlyCents: 0,
      });

      setSaveMessage(`Updated your account to the ${tierObj.name} plan ($0/mo).`);
    } catch (err: unknown) {
      setPaymentError(err instanceof Error ? err.message : 'Unable to update plan right now.');
    } finally {
      setSavingPlan(false);
    }
  }


  const submitGooglePayOrder = useCallback(
    async (params: {
      planToPay: PlanTier;
      paymentToken?: string;
      squareNonce?: string;
      paymentMethodType?: 'google_pay' | 'card';
      cardNetwork?: string;
      cardDetails?: string;
      testModeConfirm?: boolean;
    }) => {
      const calc = computeMonthlyCentsForPlan(params.planToPay, true);
      setPayingNow(true);
      setGpayError(null);
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) {
          setGpayError('Please sign in again before completing payment.');
          return;
        }

        const resp = await fetch('/api/billing/google-pay', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            plan: params.planToPay,
            billingCycle,
            extraProjects,
            extraStopsPerRoute,
            extraVolunteers,
            paymentToken: params.paymentToken,
            squareNonce: params.squareNonce,
            paymentMethodType: params.paymentMethodType,
            cardNetwork: params.cardNetwork,
            cardDetails: params.cardDetails,
            testModeConfirm: params.testModeConfirm,
          }),
        });

        const data = (await resp.json()) as {
          error?: string;
          verified?: boolean;
          subscriptionId?: string;
          renewalDate?: string;
          billingCycle?: BillingCycle;
          finalMonthlyCents?: number;
          paymentMethodBrand?: string;
          paymentMethodLast4?: string;
        };

        if (!resp.ok || !data.verified) {
          setGpayError(data.error || 'Payment could not be completed.');
          return;
        }

        const effectiveCycle: BillingCycle = data.billingCycle === 'annual' ? 'annual' : billingCycle;
        await onSavePricingDefaults({
          plan: params.planToPay,
          billingCycle: effectiveCycle,
          baseFeeCents: 0,
          ratePerMileCents: 0,
          ratePerStopCents: 0,
          compedAccess: profile?.compedAccess ?? false,
          compedReason: profile?.compedReason ?? '',
          extraProjects,
          extraStopsPerRoute,
          extraVolunteers,
          subscriptionStatus: 'active',
          subscriptionId: data.subscriptionId || '',
          subscriptionMode: 'google_pay',
          subscriptionMonthlyCents: data.finalMonthlyCents ?? calc.finalCents,
          subscriptionRenewalDate: data.renewalDate || '',
          subscriptionCanceledAt: '',
          paymentMethodBrand:
            data.paymentMethodBrand ||
            (params.paymentMethodType === 'card' ? 'Card' : 'Google Pay'),
          paymentMethodLast4: data.paymentMethodLast4 || '',
        });

        const paidAmount = ((data.finalMonthlyCents ?? calc.finalCents) / 100).toFixed(2);
        const cycleUnit = effectiveCycle === 'annual' ? '/yr' : '/mo';
        const fallbackLabel = params.paymentMethodType === 'card' ? 'Card' : 'Google Pay';
        const brandDesc = data.paymentMethodLast4
          ? `${data.paymentMethodBrand || fallbackLabel} •••• ${data.paymentMethodLast4}`
          : data.paymentMethodBrand || fallbackLabel;

        setCheckoutModalPlan(null);
        setSaveMessage(
          `${
            params.paymentMethodType === 'card' ? 'Card' : 'Google Pay'
          } payment successful ($${paidAmount}${cycleUnit} via ${brandDesc}). Your ${calc.tierObj.name} subscription is now active!`
        );
      } catch (err: unknown) {
        setGpayError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to complete payment right now. Please try again.'
        );
      } finally {
        setPayingNow(false);
      }
    },
    [
      billingCycle,
      extraProjects,
      extraStopsPerRoute,
      extraVolunteers,
      onSavePricingDefaults,
      profile?.compedAccess,
      profile?.compedReason,
    ]
  );

  const handleLaunchGooglePaySheet = useCallback(async () => {
    if (!checkoutModalPlan || !modalPricing) return;
    setGpayError(null);

    const sdkReady = await waitForGooglePaySdk(3000);
    const client = sdkReady ? createGooglePaymentsClient(googlePayConfig.environment) : null;
    if (!client) {
      setGpayReadyState('unavailable');
      setGpayError('Google Pay SDK is not available in this browser view.');
      return;
    }

    try {
      setPayingNow(true);
      const request = buildGooglePayPaymentDataRequest({
        config: googlePayConfig,
        amountUsdString: (modalPricing.finalCents / 100).toFixed(2),
        label: `Mivtzah Routes — ${modalPricing.tierObj.name} Plan (${
          modalPricing.isAnnual ? 'Annual · 20% Off' : 'Monthly'
        })`,
      });
      const paymentData = await client.loadPaymentData(request);
      const token = paymentData.paymentMethodData?.tokenizationData?.token || '';
      const cardNetwork = paymentData.paymentMethodData?.info?.cardNetwork || '';
      const cardDetails = paymentData.paymentMethodData?.info?.cardDetails || '';

      await submitGooglePayOrder({
        planToPay: checkoutModalPlan,
        paymentToken: token,
        cardNetwork,
        cardDetails,
      });
    } catch (err: unknown) {
      const errObj = err as { statusCode?: string; statusMessage?: string; message?: string };
      const code = errObj?.statusCode || '';
      const msg = errObj?.statusMessage || errObj?.message || '';
      if (code === 'CANCELED' || /abort|cancel/i.test(msg)) {
        setGpayError('Google Pay popup was closed. Click Google Pay to try again.');
      } else {
        setGpayReadyState('unavailable');
        setGpayError(
          'Google Pay wallet sheet could not open inside this embedded frame. Use Google Pay (Test Mode) or pay by card below.'
        );
      }
      setPayingNow(false);
    }
  }, [checkoutModalPlan, modalPricing, googlePayConfig, submitGooglePayOrder]);

  // Mount Square Web Payments SDK Card & Google Pay when Square is configured
  useEffect(() => {
    if (!checkoutModalPlan || !squareConfig.configured || !squareConfig.applicationId || !squareConfig.locationId) {
      setSquareCardState('idle');
      setSquareGpayReady(false);
      return;
    }

    let active = true;
    setSquareCardState('loading');
    setSquareGpayReady(false);
    setGpayError(null);

    const amountUsd = modalPricing ? (modalPricing.finalCents / 100).toFixed(2) : '0.00';

    void (async () => {
      const loaded = await waitForSquareSdk(squareConfig.environment);
      if (!active) return;
      if (!loaded || !window.Square?.payments) {
        setSquareCardState('error');
        setGpayError('Could not load Square secure card fields.');
        return;
      }

      try {
        const payments = window.Square.payments(
          squareConfig.applicationId!,
          squareConfig.locationId!
        );

        const card = await payments.card();
        if (!active) {
          await card.destroy?.().catch(() => {});
          return;
        }
        const cardHost = document.getElementById('square-card-container');
        if (cardHost) {
          cardHost.innerHTML = '';
          await card.attach('#square-card-container');
          squareCardRef.current = card;
          setSquareCardState('ready');
        }

        try {
          const payReq = payments.paymentRequest({
            countryCode: 'US',
            currencyCode: 'USD',
            total: {
              amount: amountUsd,
              label: `Mivtzah Routes — ${modalPricing?.tierObj.name || 'Subscription'}`,
            },
          });
          const gpay = await payments.googlePay(payReq);
          if (!active) {
            await gpay.destroy?.().catch(() => {});
            return;
          }
          const gpayHost = document.getElementById('square-google-pay-container');
          if (gpayHost) {
            gpayHost.innerHTML = '';
            await gpay.attach('#square-google-pay-container', {
              buttonColor: 'black',
              buttonType: 'pay',
              buttonSizeMode: 'fill',
            });
            gpayHost.onclick = async () => {
              if (!checkoutModalPlan) return;
              setPayingNow(true);
              setGpayError(null);
              try {
                const tokenResult = await gpay.tokenize();
                if (tokenResult.status !== 'OK' || !tokenResult.token) {
                  setGpayError(
                    tokenResult.errors?.[0]?.message || 'Google Pay authorization canceled.'
                  );
                  setPayingNow(false);
                  return;
                }
                await submitGooglePayOrder({
                  planToPay: checkoutModalPlan,
                  squareNonce: tokenResult.token,
                  paymentMethodType: 'google_pay',
                  cardNetwork: tokenResult.details?.card?.brand,
                  cardDetails: tokenResult.details?.card?.last4,
                });
              } catch {
                setGpayError('Google Pay could not complete. Try card payment below.');
                setPayingNow(false);
              }
            };
            setSquareGpayReady(true);
          }
        } catch {
          if (active) setSquareGpayReady(false);
        }
      } catch {
        if (active) {
          setSquareCardState('error');
          setGpayError('Unable to initialize Square payment fields.');
        }
      }
    })();

    return () => {
      active = false;
      void squareCardRef.current?.destroy?.().catch(() => {});
      squareCardRef.current = null;
    };
  }, [
    checkoutModalPlan,
    squareConfig.configured,
    squareConfig.environment,
    squareConfig.applicationId,
    squareConfig.locationId,
    modalPricing?.finalCents,
    modalPricing?.tierObj.name,
    submitGooglePayOrder,
  ]);

  // Mount direct Google Pay pay.js when Square is NOT configured
  useEffect(() => {
    if (!checkoutModalPlan || squareConfig.configured) return;
    let active = true;
    const host = gpayButtonHostRef.current;
    if (host) host.innerHTML = '';
    setGpayReadyState('checking');
    setGpayError(null);

    void (async () => {
      const loaded = await waitForGooglePaySdk(3500);
      if (!active) return;
      const client = loaded ? createGooglePaymentsClient(googlePayConfig.environment) : null;
      if (!client) {
        setGpayReadyState('unavailable');
        return;
      }
      try {
        const res = await client.isReadyToPay(buildIsReadyToPayRequest());
        if (!active) return;
        if (!res.result) {
          setGpayReadyState('unavailable');
          return;
        }
        setGpayReadyState('ready');
        if (gpayButtonHostRef.current) {
          gpayButtonHostRef.current.innerHTML = '';
          const btn = client.createButton({
            onClick: () => {
              void handleLaunchGooglePaySheet();
            },
            buttonColor: 'black',
            buttonType: 'pay',
            buttonSizeMode: 'fill',
            buttonRadius: 999,
          });
          gpayButtonHostRef.current.appendChild(btn);
        }
      } catch {
        if (active) {
          setGpayReadyState('unavailable');
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [checkoutModalPlan, squareConfig.configured, googlePayConfig.environment, handleLaunchGooglePaySheet]);

  async function handleSquareCardSubmit() {
    if (!checkoutModalPlan || !squareCardRef.current) return;
    setPayingNow(true);
    setGpayError(null);
    try {
      const result = await squareCardRef.current.tokenize();
      if (result.status !== 'OK' || !result.token) {
        setGpayError(result.errors?.[0]?.message || 'Please check your card details and try again.');
        setPayingNow(false);
        return;
      }
      await submitGooglePayOrder({
        planToPay: checkoutModalPlan,
        squareNonce: result.token,
        paymentMethodType: 'card',
        cardNetwork: result.details?.card?.brand,
        cardDetails: result.details?.card?.last4,
      });
    } catch {
      setGpayError('Unable to verify your card. Please check your card details.');
      setPayingNow(false);
    }
  }

  async function handleCardFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (!checkoutModalPlan) return;

    if (squareConfig.configured) {
      await handleSquareCardSubmit();
      return;
    }

    const cleanName = cardholderName.trim();
    const digits = cardNumberInput.replace(/\D/g, '');
    const expParts = cardExpiryInput.split('/');
    const expMonth = Number(expParts[0] || 0);
    const expYearShort = Number(expParts[1] || -1);
    const cvcDigits = cardCvcInput.replace(/\D/g, '');

    if (cleanName.length < 2) {
      setGpayError('Please enter the cardholder name.');
      return;
    }
    const isTestEnv = googlePayConfig.environment === 'TEST';
    const validNumber = isTestEnv
      ? digits.length >= 13 && digits.length <= 19
      : passesLuhnCheck(digits);
    if (!validNumber) {
      setGpayError('Please enter a valid card number.');
      return;
    }
    const now = new Date();
    const currentYearShort = now.getFullYear() % 100;
    const currentMonth = now.getMonth() + 1;
    if (
      expParts.length !== 2 ||
      expParts[1].length !== 2 ||
      expMonth < 1 ||
      expMonth > 12 ||
      expYearShort < currentYearShort ||
      (expYearShort === currentYearShort && expMonth < currentMonth)
    ) {
      setGpayError('Please enter a valid expiration date (MM/YY).');
      return;
    }
    if (cvcDigits.length < 3 || cvcDigits.length > 4) {
      setGpayError('Please enter a valid 3- or 4-digit security code.');
      return;
    }

    const network = detectCardNetwork(digits);
    const last4 = digits.slice(-4);
    await submitGooglePayOrder({
      planToPay: checkoutModalPlan,
      paymentMethodType: 'card',
      cardNetwork: network,
      cardDetails: last4,
    });
  }

  async function handleStartPayment(overridePlan?: PlanTier) {
    const planToPay = overridePlan ?? selectedPlan;
    setSelectedPlan(planToPay);
    setSaveMessage(null);
    setPaymentError(null);

    const calc = computeMonthlyCentsForPlan(planToPay, isAdminView);

    // $0 plan -> activate immediately without payment
    if (calc.finalCents <= 0) {
      await finalizeZeroDollarPlan(planToPay);
      return;
    }

    // Open Google Pay & Card Checkout modal
    setGpayError(null);
    setCardholderName('');
    setCardNumberInput('');
    setCardExpiryInput('');
    setCardCvcInput('');
    setCheckoutModalPlan(planToPay);
  }

  async function handleConfirmCancelSubscription() {
    setCancelingSub(true);
    setCancelError(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setCancelError('Please sign in again to cancel your subscription.');
        return;
      }

      const resp = await fetch('/api/billing/cancel-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          subscriptionId: profile?.subscriptionId || '',
        }),
      });
      const data = (await resp.json()) as { canceled?: boolean; canceledAt?: string; error?: string };
      if (!resp.ok || !data.canceled) {
        setCancelError(data.error || 'Could not cancel subscription right now.');
        return;
      }

      await onSavePricingDefaults({
        plan: 'starter',
        billingCycle: 'monthly',
        baseFeeCents: 0,
        ratePerMileCents: 0,
        ratePerStopCents: 0,
        compedAccess: false,
        compedReason: '',
        extraProjects: 0,
        extraStopsPerRoute: 0,
        extraVolunteers: 0,
        subscriptionStatus: 'canceled',
        subscriptionId: '',
        subscriptionMonthlyCents: 0,
        subscriptionRenewalDate: '',
        subscriptionCanceledAt: data.canceledAt || new Date().toISOString(),
        paymentMethodBrand: '',
        paymentMethodLast4: '',
      });

      setSelectedPlan('starter');
      setBillingCycle('monthly');
      setExtraProjects(0);
      setExtraStopsPerRoute(0);
      setExtraVolunteers(0);
      setShowCancelModal(false);
      setSaveMessage(
        `Subscription canceled. Future billing has been stopped and your account is now on the ${resolvedTiers[0].name} plan.`
      );
    } catch {
      setCancelError('Network error canceling subscription. Please try again.');
    } finally {
      setCancelingSub(false);
    }
  }

  function renderCancelModal() {
    if (!showCancelModal) return null;
    const starterResolved = resolvedTiers[0];
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  <EditableText textKey="cancel_modal_title" defaultText="Cancel Subscription?" />
                </h3>
                <p className="text-xs text-slate-500">
                  {currentProfileTierObj.name} • ${(currentPaidMonthlyCents / 100).toFixed(2)}
                  {currentPaidBillingUnit}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCancelModal(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              aria-label="Close cancel modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600 space-y-1.5">
            <p className="font-semibold text-slate-800">
              <EditableText
                textKey="cancel_modal_what_happens"
                defaultText="What happens when you cancel:"
              />
            </p>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                <EditableText
                  textKey="cancel_modal_b1"
                  defaultText="Recurring billing stops immediately ($0/mo going forward)."
                />
              </li>
              <li>
                Your account moves back to {starterResolved.name} ({starterResolved.maxProjects},{' '}
                {starterResolved.maxStopsPerRoute}, {starterResolved.includedVolunteers}).
              </li>
              <li>
                <EditableText
                  textKey="cancel_modal_b3"
                  defaultText="Your existing contacts, routes, and check-in history remain saved."
                />
              </li>
            </ul>
          </div>

          {cancelError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {cancelError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={cancelingSub}
              onClick={() => setShowCancelModal(false)}
              className="min-h-[38px] rounded-full border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <EditableText textKey="cancel_modal_keep_btn" defaultText="Keep Subscription" />
            </button>
            <button
              type="button"
              disabled={cancelingSub}
              onClick={() => void handleConfirmCancelSubscription()}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{cancelingSub ? 'Canceling...' : 'Confirm Cancel'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // ACCOUNT & SETTINGS PAGE
  // =========================================================================
  if (activeSection === 'account') {
    const currentPlanName = currentProfileTierObj.name;

    return (
      <div className="min-h-full bg-white px-5 py-8 sm:px-10 sm:py-12">
        <div className="mx-auto max-w-2xl space-y-8">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              <EditableText textKey="account_page_title" defaultText="Account" />
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {profile?.email || 'Shliach Workspace Account'}
            </p>
          </div>

          {saveMessage && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>{saveMessage}</span>
            </div>
          )}

          <hr className="border-slate-200" />

          {/* Current Plan & Subscription Controls */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                <EditableText textKey="account_current_plan_label" defaultText="Current Plan:" />{' '}
                {currentPlanName}
              </h2>
              {canCancelSubscription && (
                <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Active • ${(currentPaidMonthlyCents / 100).toFixed(2)}
                  {currentPaidBillingUnit}
                </span>
              )}
              {profile?.subscriptionStatus === 'canceled' && !canCancelSubscription && (
                <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  Canceled
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500">
              {canCancelSubscription ? (
                <>
                  {profile?.paymentMethodBrand && profile?.paymentMethodLast4
                    ? `Billed to ${profile.paymentMethodBrand} •••• ${profile.paymentMethodLast4}. `
                    : 'Active recurring subscription. '}
                  {profile?.subscriptionRenewalDate
                    ? `Next renewal: ${formatShortDate(profile.subscriptionRenewalDate)}.`
                    : 'Manage your plan or cancel anytime.'}
                </>
              ) : (
                <EditableText
                  textKey="account_plan_manage_sub"
                  defaultText="Manage your subscription plan and account settings."
                />
              )}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onChangeSection('plans')}
                className="min-h-[38px] rounded-full bg-[#0D7A6B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0A6357] cursor-pointer"
              >
                <EditableText textKey="account_view_plans_btn" defaultText="View Plans" />
              </button>

              {canCancelSubscription && (
                <button
                  type="button"
                  onClick={() => {
                    setCancelError(null);
                    setShowCancelModal(true);
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-white px-5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <EditableText
                    textKey="account_cancel_sub_btn"
                    defaultText="Cancel Subscription"
                  />
                </button>
              )}
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* Usage & Capacity Bars */}
          <section className="space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                <EditableText textKey="account_usage_title" defaultText="Workspace Usage" />
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                <EditableText
                  textKey="account_usage_sub"
                  defaultText="Active projects, volunteers, and stop capacity on your account."
                />
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">
                    <EditableText textKey="account_usage_projects" defaultText="Projects" />
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {projectsCount} of {liveLimits.maxProjectsNum ?? 'Unlimited'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-teal-400"
                    style={{ width: `${pctBar(projectsCount, liveLimits.maxProjectsNum)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">
                    <EditableText textKey="account_usage_volunteers" defaultText="Volunteers" />
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {volunteersCount} of {liveLimits.maxVolunteersNum ?? 'Unlimited'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-300"
                    style={{ width: `${pctBar(volunteersCount, liveLimits.maxVolunteersNum)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">
                    <EditableText
                      textKey="account_usage_stops"
                      defaultText="Largest Route Stops"
                    />
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {highestStopsOnAnyRoute} of {liveLimits.maxStopsPerRouteNum ?? 'Unlimited'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-300"
                    style={{
                      width: `${pctBar(highestStopsOnAnyRoute, liveLimits.maxStopsPerRouteNum)}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">
                    <EditableText
                      textKey="account_usage_contacts"
                      defaultText="Saved Contacts"
                    />
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {savedContactsCount} contacts
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-emerald-400" style={{ width: '35%' }} />
                </div>
              </div>
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* Account Security */}
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              <EditableText textKey="account_security_title" defaultText="Account Security" />
            </h2>
            <p className="text-xs text-slate-500">
              <EditableText
                textKey="account_security_sub"
                defaultText="Sign out of your account on this device. Only one active sign-in is allowed at a time."
              />
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <EditableText textKey="account_signout_btn" defaultText="Sign out" />
              </button>
            </div>
          </section>
        </div>

        {renderCancelModal()}
      </div>
    );
  }

  // =========================================================================
  // PLANS & PAYMENT PAGE
  // =========================================================================
  const isAnnualBilling = billingCycle === 'annual';

  return (
    <div className="min-h-full bg-white px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="text-center space-y-3.5">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
            <EditableText textKey="pricing_page_title" defaultText="Plans and Pricing" />
          </h1>
          <p className="text-sm text-slate-500 flex items-center justify-center gap-2 flex-wrap">
            <EditableText
              textKey="pricing_page_subtitle"
              defaultText="Choose the plan that fits your team and pay securely with"
            />
            <GooglePayBadge />
          </p>

          {/* Monthly vs Annual (20% Off) Billing Cycle Switch */}
          <div className="flex flex-col items-center gap-1.5 pt-1">
            <div
              className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 p-1"
              role="group"
              aria-label="Billing frequency"
            >
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  !isAnnualBilling
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <EditableText textKey="pricing_toggle_monthly" defaultText="Monthly" />
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  isAnnualBilling
                    ? 'bg-[#0D7A6B] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <EditableText textKey="pricing_toggle_annual" defaultText="Annual" />
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isAnnualBilling
                      ? 'bg-white text-[#0D7A6B]'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  <EditableText textKey="pricing_annual_save_badge" defaultText="Save 20%" />
                </span>
              </button>
            </div>
            <p className="text-[11px] font-medium text-emerald-700">
              <EditableText
                textKey="pricing_annual_helper"
                defaultText={
                  isAnnualBilling
                    ? '20% annual discount applied to all paid plans and capacity add-ons.'
                    : 'Switch to Annual billing to get 20% off every paid plan & add-on.'
                }
              />
            </p>
          </div>
        </div>

        {/* Active Subscription Status Banner with Cancel Subscription */}
        {canCancelSubscription && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50/60 px-5 py-4">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#0D7A6B] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <EditableText
                    textKey="pricing_active_sub_badge"
                    defaultText="Active Subscription"
                  />
                </span>
                <span className="text-sm font-bold text-slate-900">
                  {currentProfileTierObj.name} — ${(currentPaidMonthlyCents / 100).toFixed(2)}
                  {currentPaidBillingUnit}
                </span>
              </div>
              <p className="text-xs text-slate-600">
                {profile?.paymentMethodBrand && profile?.paymentMethodLast4
                  ? `Paid via ${profile.paymentMethodBrand} •••• ${profile.paymentMethodLast4}`
                  : profile?.subscriptionMode === 'google_pay'
                  ? `Paid via ${profile?.paymentMethodBrand || 'Google Pay'}`
                  : `Recurring ${
                      profile?.billingCycle === 'annual' ? 'annual' : 'monthly'
                    } subscription`}
                {profile?.subscriptionRenewalDate
                  ? ` • Renews ${formatShortDate(profile.subscriptionRenewalDate)}`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCancelError(null);
                setShowCancelModal(true);
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-white px-4 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <EditableText textKey="pricing_cancel_sub_btn" defaultText="Cancel Subscription" />
            </button>
          </div>
        )}

        {saveMessage && (
          <div className="mx-auto max-w-xl rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-xs font-semibold text-emerald-900 flex items-center justify-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{saveMessage}</span>
          </div>
        )}

        {paymentError && (
          <div className="mx-auto max-w-xl rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-xs font-semibold text-rose-800">
            {paymentError}
          </div>
        )}

        {/* 4-Column Plan Cards */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 items-stretch">
          {resolvedTiers.map((p) => {
            const isCurrent = (profile?.plan ?? 'starter') === p.id;
            const isSelected = selectedPlan === p.id;
            const isPopular = p.id === 'pro_plus';
            const planKey = `tier_price_${p.id}`;
            const rawPriceUsd = getPrice(planKey, p.monthlyPriceUsd);
            const disc = applyItemDiscountUsd(rawPriceUsd, planKey, itemDiscounts);
            const annualEffectiveMonthlyUsd =
              isAnnualBilling && disc.finalUsd > 0
                ? Math.round(disc.finalUsd * 0.8 * 100) / 100
                : disc.finalUsd;
            const annualBilledTotalUsd =
              isAnnualBilling && disc.finalUsd > 0
                ? Math.round(disc.finalUsd * 12 * 0.8 * 100) / 100
                : disc.finalUsd;

            return (
              <div
                key={p.id}
                onClick={() => setSelectedPlan(p.id)}
                className={`relative flex flex-col justify-between rounded-2xl bg-white p-6 transition-all cursor-pointer ${
                  isPopular
                    ? 'border-2 border-[#0D7A6B] shadow-md'
                    : isSelected
                    ? 'border-2 border-slate-900'
                    : 'border border-slate-200 hover:border-slate-300'
                }`}
              >
                {isPopular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#0D7A6B] px-3 py-0.5 text-[11px] font-semibold text-white">
                    <EditableText textKey="pricing_popular_badge" defaultText="Popular" />
                  </span>
                )}

                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`text-xs font-bold uppercase tracking-wider ${
                        isPopular ? 'text-[#0D7A6B]' : 'text-slate-500'
                      }`}
                    >
                      <EditableText textKey={`plan_name_${p.id}`} defaultText={p.name} />
                    </p>
                    {disc.discountUsd > 0 ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        {disc.badgeText}
                      </span>
                    ) : isAnnualBilling && disc.finalUsd > 0 ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        20% OFF
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      {(disc.discountUsd > 0 || (isAnnualBilling && disc.finalUsd > 0)) && (
                        <span className="font-mono text-lg text-slate-400 line-through tabular-nums">
                          {fmtUsd(disc.discountUsd > 0 ? disc.originalUsd : disc.finalUsd)}
                        </span>
                      )}
                      {isAnnualBilling && disc.finalUsd > 0 ? (
                        <span className="font-display text-4xl font-bold text-slate-900 tabular-nums">
                          {fmtUsd(annualEffectiveMonthlyUsd)}
                        </span>
                      ) : disc.discountUsd > 0 ? (
                        <span className="font-display text-4xl font-bold text-slate-900 tabular-nums">
                          {fmtUsd(disc.finalUsd)}
                        </span>
                      ) : (
                        <span className="font-display text-4xl font-bold text-slate-900 tabular-nums">
                          <EditablePrice priceKey={planKey} defaultUsd={p.monthlyPriceUsd} />
                        </span>
                      )}
                      <span className="text-xs text-slate-500">/mo</span>
                    </div>

                    {isAnnualBilling && disc.finalUsd > 0 && (
                      <p className="text-[11px] font-semibold text-emerald-700">
                        Billed {fmtUsd(annualBilledTotalUsd)}/yr (20% off annual)
                      </p>
                    )}

                    {isAdmin && editMode && (disc.discountUsd > 0 || (isAnnualBilling && disc.finalUsd > 0)) && (
                      <p className="text-[11px] text-amber-800">
                        Base monthly:{' '}
                        <EditablePrice priceKey={planKey} defaultUsd={p.monthlyPriceUsd} />
                        /mo
                      </p>
                    )}
                  </div>

                  <hr className="border-slate-100" />

                  <div className="space-y-1.5 text-center text-xs text-slate-600 py-1">
                    <p className="font-semibold text-slate-900">
                      <EditableText
                        textKey={`plan_stops_${p.id}`}
                        defaultText={p.maxStopsPerRoute}
                      />
                    </p>
                    <p>
                      <EditableText
                        textKey={`plan_projects_${p.id}`}
                        defaultText={p.maxProjects}
                      />
                    </p>
                    <p>
                      <EditableText
                        textKey={`plan_volunteers_${p.id}`}
                        defaultText={p.includedVolunteers}
                      />
                    </p>
                  </div>

                  {p.additions && p.additions.length > 0 ? (
                    <div className="border-t border-slate-100 pt-3 space-y-2 text-left">
                      {p.additionsHeading && (
                        <p className="text-[11px] font-medium text-slate-500">
                          <EditableText
                            textKey={`plan_add_heading_${p.id}`}
                            defaultText={p.additionsHeading}
                          />
                        </p>
                      )}
                      <ul className="space-y-1.5">
                        {p.additions.map((item, idx) => (
                          <li
                            key={item}
                            className="flex items-start gap-2 text-xs text-slate-900"
                          >
                            <Check
                              className="h-3.5 w-3.5 text-[#0D7A6B] shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <strong className="font-bold leading-snug">
                              <EditableText
                                textKey={`plan_add_${p.id}_${idx}`}
                                defaultText={item}
                              />
                            </strong>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div className="border-t border-slate-100 pt-3 text-left">
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        <EditableText
                          textKey={`plan_features_${p.id}`}
                          defaultText={p.billingFeatures}
                          multiline
                        />
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={savingPlan}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleStartPayment(p.id);
                  }}
                  className={`mt-6 min-h-[40px] w-full rounded-full px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isCurrent && !isAdminView
                      ? 'border border-[#0D7A6B] bg-teal-50 text-[#0D7A6B]'
                      : 'bg-[#0D7A6B] text-white hover:bg-[#0A6357]'
                  }`}
                >
                  {isCurrent && !isAdminView ? (
                    <EditableText textKey="pricing_current_plan_btn" defaultText="Current Plan" />
                  ) : disc.finalUsd > 0 ? (
                    `Choose ${p.name} — ${
                      isAnnualBilling
                        ? `${fmtUsd(annualBilledTotalUsd)}/yr`
                        : `${fmtUsd(disc.finalUsd)}/mo`
                    }`
                  ) : (
                    `Switch to ${p.name}`
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Capacity Add-Ons */}
        <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                <EditableText
                  textKey="addons_section_title"
                  defaultText="Optional Capacity Add-Ons"
                />
              </h2>
              <p className="text-xs text-slate-500">
                <EditableText
                  textKey="addons_section_sub"
                  defaultText="Expand stops, volunteers, or projects on any plan. Annual billing saves 20%."
                />
              </p>
            </div>
            {isAnnualBilling && (
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800">
                20% Annual Discount Active
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              {
                titleKey: 'addons_stops_title',
                defaultTitle: 'Extra Stops / Route',
                choices: STOPS_ADDON_CHOICES,
                selectedVal: extraStopsPerRoute,
                onSelect: setExtraStopsPerRoute,
              },
              {
                titleKey: 'addons_volunteers_title',
                defaultTitle: 'Extra Volunteers',
                choices: VOLUNTEERS_ADDON_CHOICES,
                selectedVal: extraVolunteers,
                onSelect: setExtraVolunteers,
              },
              {
                titleKey: 'addons_projects_title',
                defaultTitle: 'Extra Projects',
                choices: PROJECTS_ADDON_CHOICES,
                selectedVal: extraProjects,
                onSelect: setExtraProjects,
              },
            ].map((group) => (
              <div
                key={group.titleKey}
                className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
              >
                <p className="text-xs font-bold text-slate-800">
                  <EditableText textKey={group.titleKey} defaultText={group.defaultTitle} />
                </p>
                <div className="space-y-1.5">
                  {group.choices.map((c) => {
                    const active = group.selectedVal === c.amount;
                    const baseAddonUsd =
                      c.amount > 0 ? getPrice(c.priceKey, c.defaultPriceUsd) : 0;
                    const addonDisc = applyItemDiscountUsd(baseAddonUsd, c.priceKey, itemDiscounts);
                    const annualEq =
                      isAnnualBilling && addonDisc.finalUsd > 0
                        ? Math.round(addonDisc.finalUsd * 0.8 * 100) / 100
                        : addonDisc.finalUsd;
                    return (
                      <div
                        key={c.priceKey}
                        onClick={() => group.onSelect(c.amount)}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                          active
                            ? 'border-[#0D7A6B] bg-teal-50/70 font-semibold text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">{c.label}</span>
                        {c.amount <= 0 ? (
                          <span className="font-mono text-[11px] text-slate-500">$0</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 shrink-0 font-mono text-[11px]">
                            {isAnnualBilling ? (
                              <>
                                <span className="text-slate-900">{fmtUsd(annualEq)}/mo</span>
                                {isAdmin && editMode && (
                                  <EditablePrice
                                    priceKey={c.priceKey}
                                    defaultUsd={c.defaultPriceUsd}
                                  />
                                )}
                              </>
                            ) : (
                              <>
                                <EditablePrice
                                  priceKey={c.priceKey}
                                  defaultUsd={c.defaultPriceUsd}
                                />
                                <span>/mo</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Compare Plans Table */}
        <section className="space-y-4 pt-2">
          <h2 className="text-center font-display text-xl font-bold text-slate-900">
            <EditableText textKey="compare_plans_title" defaultText="Compare plans" />
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-900">
                  <th className="py-3 pr-4 font-semibold" />
                  {resolvedTiers.map((t) => (
                    <th
                      key={t.id}
                      className={`py-3 px-4 text-center font-bold ${
                        t.id === 'pro_plus' ? 'text-[#0D7A6B]' : 'text-slate-900'
                      }`}
                    >
                      <EditableText textKey={`plan_name_${t.id}`} defaultText={t.name} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-600">
                <tr>
                  <td className="py-3.5 pr-4 font-medium text-slate-800">
                    <EditableText textKey="compare_row_price" defaultText="Price" />
                  </td>
                  {resolvedTiers.map((t) => {
                    const pKey = `tier_price_${t.id}`;
                    const pUsd = getPrice(pKey, t.monthlyPriceUsd);
                    const pDisc = applyItemDiscountUsd(pUsd, pKey, itemDiscounts);
                    const pEq =
                      isAnnualBilling && pDisc.finalUsd > 0
                        ? Math.round(pDisc.finalUsd * 0.8 * 100) / 100
                        : pDisc.finalUsd;
                    return (
                      <td key={t.id} className="py-3.5 px-4 text-center font-mono">
                        {pEq === 0 ? (
                          '$0/mo'
                        ) : isAnnualBilling ? (
                          <span>{fmtUsd(pEq)}/mo (yr)</span>
                        ) : (
                          <span>
                            <EditablePrice priceKey={pKey} defaultUsd={t.monthlyPriceUsd} />/mo
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 font-medium text-slate-800">
                    <EditableText textKey="compare_row_projects" defaultText="Projects" />
                  </td>
                  {resolvedTiers.map((t) => (
                    <td key={t.id} className="py-3.5 px-4 text-center font-mono">
                      {t.maxProjectsNum ?? 'Unlimited'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 font-medium text-slate-800">
                    <EditableText textKey="compare_row_stops" defaultText="Stops per route" />
                  </td>
                  {resolvedTiers.map((t) => (
                    <td key={t.id} className="py-3.5 px-4 text-center font-mono">
                      {t.maxStopsPerRouteNum ?? 'Unlimited'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 font-medium text-slate-800">
                    <EditableText textKey="compare_row_volunteers" defaultText="Volunteers" />
                  </td>
                  {resolvedTiers.map((t) => (
                    <td key={t.id} className="py-3.5 px-4 text-center font-mono">
                      {t.maxVolunteersNum ?? 'Unlimited'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>


      {/* Google Pay & Card Checkout Modal */}
      {checkoutModalPlan && modalPricing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Checkout"
        >
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between bg-[#111827] px-5 py-4 text-white sticky top-0 z-10">
              <div className="flex items-center gap-2.5">
                <GooglePayBadge />
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm font-bold">
                      <EditableText textKey="checkout_modal_title" defaultText="Checkout" />
                    </h3>
                    {googlePayConfig.environment === 'TEST' && (
                      <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                        Test Mode
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300">
                    {googlePayConfig.merchantName} •{' '}
                    {modalPricing.isAnnual
                      ? 'Annual Subscription (20% Off)'
                      : 'Monthly Subscription'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutModalPlan(null)}
                className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Close checkout"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Order Summary */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-700">
                  <span>
                    {modalPricing.tierObj.name} Plan (
                    {modalPricing.isAnnual ? 'Annual' : 'Monthly'})
                  </span>
                  <span className="font-mono font-semibold">${modalPricing.baseUsd.toFixed(2)}/mo</span>
                </div>
                {modalPricing.addonsUsd > 0 && (
                  <div className="flex items-center justify-between text-slate-700">
                    <span>Capacity Add-Ons</span>
                    <span className="font-mono font-semibold">
                      +${modalPricing.addonsUsd.toFixed(2)}/mo
                    </span>
                  </div>
                )}
                {modalPricing.itemDiscountSavingsUsd > 0 && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span>Item Discounts Applied</span>
                    <span className="font-mono font-semibold">
                      -${modalPricing.itemDiscountSavingsUsd.toFixed(2)}
                    </span>
                  </div>
                )}
                {modalPricing.isAnnual && modalPricing.annualSavingsUsd > 0 && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span>Annual Plan Discount (20% Off)</span>
                    <span className="font-mono font-semibold">
                      -${modalPricing.annualSavingsUsd.toFixed(2)}/yr
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-slate-200 pt-2 mt-2 text-sm font-bold text-slate-900">
                  <span>
                    <EditableText textKey="checkout_total_label" defaultText="Total Due Today" />
                  </span>
                  <span className="font-mono tabular-nums">
                    ${(modalPricing.finalCents / 100).toFixed(2)}
                    {modalPricing.isAnnual ? '/yr' : '/mo'}
                  </span>
                </div>
              </div>

              {gpayError && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                  {gpayError}
                </div>
              )}

              {/* Google Pay Section */}
              {squareConfig.configured ? (
                <div className="space-y-2.5">
                  <div
                    id="square-google-pay-container"
                    className={squareGpayReady ? 'w-full min-h-[46px]' : 'hidden'}
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {gpayReadyState === 'checking' && (
                    <div className="flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <Loader2 className="h-4 w-4 animate-spin text-slate-500" aria-hidden="true" />
                      <span>Loading Google Pay...</span>
                    </div>
                  )}

                  <div
                    ref={gpayButtonHostRef}
                    className={gpayReadyState === 'ready' ? 'w-full min-h-[46px]' : 'hidden'}
                  />

                  {gpayReadyState === 'unavailable' && googlePayConfig.environment === 'TEST' && (
                    <button
                      type="button"
                      disabled={payingNow}
                      onClick={() =>
                        void submitGooglePayOrder({
                          planToPay: checkoutModalPlan,
                          cardNetwork: 'VISA',
                          cardDetails: '4242',
                          testModeConfirm: true,
                        })
                      }
                      className="min-h-[46px] w-full inline-flex items-center justify-center gap-2.5 rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-60 cursor-pointer transition-colors"
                    >
                      <GooglePayBadge />
                      <span>
                        {payingNow
                          ? 'Processing Google Pay...'
                          : `Pay $${(modalPricing.finalCents / 100).toFixed(2)}${
                              modalPricing.isAnnual ? '/yr' : '/mo'
                            } with Google Pay`}
                      </span>
                    </button>
                  )}

                  {gpayReadyState === 'unavailable' && googlePayConfig.environment === 'PRODUCTION' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                      Google Pay express sheet is unavailable in this frame — enter your card details below.
                    </div>
                  )}
                </div>
              )}

              {/* Divider */}
              <div className="relative flex items-center py-0.5">
                <div className="grow border-t border-slate-200" />
                <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Or pay with card
                </span>
                <div className="grow border-t border-slate-200" />
              </div>

              {/* Card Input Form (Square Hosted Fields when configured, or built-in Test Mode card input) */}
              {squareConfig.configured ? (
                <form onSubmit={(e) => void handleCardFormSubmit(e)} className="space-y-3">
                  {squareCardState === 'loading' && (
                    <div className="flex min-h-[56px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <Loader2 className="h-4 w-4 animate-spin text-slate-500" aria-hidden="true" />
                      <span>Loading secure card fields...</span>
                    </div>
                  )}
                  <div
                    id="square-card-container"
                    className={squareCardState === 'loading' ? 'hidden' : 'min-h-[56px]'}
                  />
                  <button
                    type="submit"
                    disabled={payingNow || squareCardState !== 'ready'}
                    className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0D7A6B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {payingNow
                        ? 'Charging Card...'
                        : `Pay $${(modalPricing.finalCents / 100).toFixed(2)}${
                            modalPricing.isAnnual ? '/yr' : '/mo'
                          } with Card`}
                    </span>
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleCardFormSubmit(e)} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="card-holder-name" className="block text-[11px] font-medium text-slate-700">
                      Name on Card
                    </label>
                    {googlePayConfig.environment === 'TEST' && (
                      <button
                        type="button"
                        onClick={() => {
                          setGpayError(null);
                          setCardholderName(profile?.displayName || 'Test User');
                          setCardNumberInput('4242 4242 4242 4242');
                          setCardExpiryInput('12/28');
                          setCardCvcInput('123');
                        }}
                        className="text-[11px] font-semibold text-[#0D7A6B] hover:underline cursor-pointer"
                      >
                        Fill test card
                      </button>
                    )}
                  </div>
                  <input
                    id="card-holder-name"
                    type="text"
                    required
                    autoComplete="cc-name"
                    value={cardholderName}
                    onChange={(e) => setCardholderName(e.target.value)}
                    placeholder="Full name"
                    className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-[#0D7A6B] focus:outline-none"
                  />

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="card-number" className="block text-[11px] font-medium text-slate-700">
                        Card Number
                      </label>
                      {cardNumberInput.replace(/\D/g, '').length >= 1 && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          {detectCardNetwork(cardNumberInput.replace(/\D/g, ''))}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <CreditCard
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="card-number"
                        type="text"
                        inputMode="numeric"
                        required
                        autoComplete="cc-number"
                        value={cardNumberInput}
                        onChange={(e) => setCardNumberInput(formatCardNumberInput(e.target.value))}
                        placeholder="4242 4242 4242 4242"
                        className="w-full min-h-[38px] rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-[#0D7A6B] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="card-expiry" className="block text-[11px] font-medium text-slate-700 mb-1">
                        Expiration
                      </label>
                      <input
                        id="card-expiry"
                        type="text"
                        inputMode="numeric"
                        required
                        autoComplete="cc-exp"
                        value={cardExpiryInput}
                        onChange={(e) => setCardExpiryInput(formatExpiryInput(e.target.value))}
                        placeholder="MM/YY"
                        className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-[#0D7A6B] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="card-cvc" className="block text-[11px] font-medium text-slate-700 mb-1">
                        CVC
                      </label>
                      <input
                        id="card-cvc"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        autoComplete="cc-csc"
                        value={cardCvcInput}
                        onChange={(e) => setCardCvcInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="123"
                        className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-[#0D7A6B] focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={payingNow}
                    className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0D7A6B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0A6357] disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {payingNow
                        ? 'Processing Payment...'
                        : `Pay $${(modalPricing.finalCents / 100).toFixed(2)}${
                            modalPricing.isAnnual ? '/yr' : '/mo'
                          } with Card`}
                    </span>
                  </button>
                </form>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-400">
                  Google Pay &amp; Card • Cancel anytime
                </span>
                <button
                  type="button"
                  disabled={payingNow}
                  onClick={() => setCheckoutModalPlan(null)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {renderCancelModal()}
    </div>
  );
}
