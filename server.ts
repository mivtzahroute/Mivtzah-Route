import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', override: false });
dotenv.config({ override: false });
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface FirebaseClientConfig {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseClientConfig {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    return JSON.parse(raw) as FirebaseClientConfig;
  } catch {
    return {};
  }
}

const FIREBASE_CONFIG = loadFirebaseConfig();

const DEFAULT_PLAN_PRICES_USD: Record<string, { name: string; monthlyUsd: number }> = {
  starter: { name: 'Starters', monthlyUsd: 0 },
  growth: { name: 'Small Community', monthlyUsd: 19 },
  pro_plus: { name: 'Average Community', monthlyUsd: 39 },
  enterprise: { name: 'Large Community', monthlyUsd: 79 },
};

const STOPS_ADDON_MAP: Record<number, { key: string; defaultUsd: number }> = {
  0: { key: 'addon_stops_0_price', defaultUsd: 0 },
  100: { key: 'addon_stops_100_price', defaultUsd: 5 },
  500: { key: 'addon_stops_500_price', defaultUsd: 15 },
  5000: { key: 'addon_stops_unlimited_price', defaultUsd: 30 },
};

const VOLUNTEERS_ADDON_MAP: Record<number, { key: string; defaultUsd: number }> = {
  0: { key: 'addon_volunteers_0_price', defaultUsd: 0 },
  25: { key: 'addon_volunteers_25_price', defaultUsd: 5 },
  100: { key: 'addon_volunteers_100_price', defaultUsd: 15 },
  5000: { key: 'addon_volunteers_unlimited_price', defaultUsd: 30 },
};

const PROJECTS_ADDON_MAP: Record<number, { key: string; defaultUsd: number }> = {
  0: { key: 'addon_projects_0_price', defaultUsd: 0 },
  10: { key: 'addon_projects_10_price', defaultUsd: 5 },
  50: { key: 'addon_projects_50_price', defaultUsd: 15 },
  500: { key: 'addon_projects_unlimited_price', defaultUsd: 30 },
};

interface ServerItemDiscount {
  type: 'percent' | 'fixed';
  value: number;
  active: boolean;
}

interface FirestoreTypedValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  mapValue?: { fields?: Record<string, FirestoreTypedValue> };
}

function readFsNumber(v?: FirestoreTypedValue): number | null {
  if (!v) return null;
  if (typeof v.doubleValue === 'number' && Number.isFinite(v.doubleValue)) return v.doubleValue;
  if (typeof v.integerValue === 'string') {
    const n = Number(v.integerValue);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

async function loadLiveWorkspacePricing(): Promise<{
  priceOverrides: Record<string, number>;
  itemDiscounts: Record<string, ServerItemDiscount>;
  planNames: Record<string, string>;
}> {
  const empty = { priceOverrides: {}, itemDiscounts: {}, planNames: {} };
  if (!FIREBASE_CONFIG.projectId || !FIREBASE_CONFIG.apiKey) return empty;
  const dbId = FIREBASE_CONFIG.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_CONFIG.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/settings/workspace?key=${encodeURIComponent(
    FIREBASE_CONFIG.apiKey
  )}`;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return empty;
    const docData = (await resp.json()) as { fields?: Record<string, FirestoreTypedValue> };
    const fields = docData.fields || {};

    const priceOverrides: Record<string, number> = {};
    const priceFields = fields.priceOverrides?.mapValue?.fields || {};
    for (const [k, val] of Object.entries(priceFields)) {
      const n = readFsNumber(val);
      if (n !== null && n >= 0 && n <= 100000) {
        priceOverrides[k] = Math.round(n * 100) / 100;
      }
    }

    const itemDiscounts: Record<string, ServerItemDiscount> = {};
    const discFields = fields.itemDiscounts?.mapValue?.fields || {};
    for (const [k, val] of Object.entries(discFields)) {
      const inner = val.mapValue?.fields;
      if (!inner) continue;
      const active = Boolean(inner.active?.booleanValue);
      const value = readFsNumber(inner.value) ?? 0;
      const type = inner.type?.stringValue === 'fixed' ? 'fixed' : 'percent';
      if (active && value > 0) {
        itemDiscounts[k] = { type, value, active: true };
      }
    }

    const planNames: Record<string, string> = {};
    const planFields = fields.planOverrides?.mapValue?.fields || {};
    for (const [k, val] of Object.entries(planFields)) {
      const nameStr = val.mapValue?.fields?.name?.stringValue?.trim();
      if (nameStr) planNames[k] = nameStr;
    }

    return { priceOverrides, itemDiscounts, planNames };
  } catch {
    return empty;
  }
}

function applyServerItemDiscountUsd(
  baseUsd: number,
  itemKey: string,
  itemDiscounts: Record<string, ServerItemDiscount>
): number {
  const safeBase = Math.max(0, Math.round(baseUsd * 100) / 100);
  const disc = itemDiscounts[itemKey];
  if (!disc || !disc.active || safeBase <= 0 || disc.value <= 0) return safeBase;
  const off =
    disc.type === 'percent'
      ? Math.round(((safeBase * Math.min(100, disc.value)) / 100) * 100) / 100
      : Math.min(safeBase, Math.round(disc.value * 100) / 100);
  return Math.max(0, Math.round((safeBase - off) * 100) / 100);
}


interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(req: express.Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192 || !FIREBASE_CONFIG.apiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    return {
      uid: u.localId,
      email: u.email || '',
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

function getSquareConfig(): {
  configured: boolean;
  environment: 'sandbox' | 'production';
  applicationId?: string;
  locationId?: string;
  accessToken?: string;
} {
  const applicationId = (process.env.SQUARE_APPLICATION_ID || '').trim();
  const locationId = (process.env.SQUARE_LOCATION_ID || '').trim();
  const accessToken = (process.env.SQUARE_ACCESS_TOKEN || '').trim();
  const requestedEnv = (process.env.SQUARE_ENVIRONMENT || '').trim().toLowerCase();
  const environment: 'sandbox' | 'production' =
    requestedEnv === 'production' && !applicationId.startsWith('sandbox-')
      ? 'production'
      : 'sandbox';
  const configured = Boolean(applicationId && locationId && accessToken);
  return {
    configured,
    environment,
    applicationId: configured ? applicationId : undefined,
    locationId: configured ? locationId : undefined,
    accessToken: configured ? accessToken : undefined,
  };
}

function getGooglePayConfig() {
  const square = getSquareConfig();
  const merchantId = (process.env.GOOGLE_PAY_MERCHANT_ID || '').trim();
  const requestedEnv = (process.env.GOOGLE_PAY_ENVIRONMENT || '').trim().toUpperCase();
  const environment: 'TEST' | 'PRODUCTION' =
    requestedEnv === 'PRODUCTION' && merchantId ? 'PRODUCTION' : 'TEST';

  const gateway =
    (process.env.GOOGLE_PAY_GATEWAY || '').trim() ||
    (square.configured ? 'square' : 'example');

  const gatewayMerchantId =
    (process.env.GOOGLE_PAY_GATEWAY_MERCHANT_ID || '').trim() ||
    (gateway === 'square' && square.applicationId
      ? square.applicationId
      : gateway === 'example'
      ? 'exampleGatewayMerchantId'
      : undefined);

  return {
    environment,
    merchantId: merchantId || undefined,
    merchantName: (process.env.GOOGLE_PAY_MERCHANT_NAME || '').trim() || 'Mivtzah Routes',
    gateway,
    gatewayMerchantId,
  };
}

async function computeAuthoritativePlanPrice(params: {
  plan: string;
  extraProjects: number;
  extraStopsPerRoute: number;
  extraVolunteers: number;
  billingCycle?: 'monthly' | 'annual';
  promoCode?: unknown;
  promoDiscountCents?: unknown;
}) {
  const livePricing = await loadLiveWorkspacePricing();
  const planKey = `tier_price_${params.plan}`;
  const planInfo = DEFAULT_PLAN_PRICES_USD[params.plan];
  const planDisplayName = livePricing.planNames[params.plan] || planInfo.name;
  const basePlanUsd =
    typeof livePricing.priceOverrides[planKey] === 'number'
      ? livePricing.priceOverrides[planKey]
      : planInfo.monthlyUsd;
  const discountedPlanUsd = applyServerItemDiscountUsd(
    basePlanUsd,
    planKey,
    livePricing.itemDiscounts
  );

  const stopsEntry = STOPS_ADDON_MAP[params.extraStopsPerRoute];
  const stopsUsd = applyServerItemDiscountUsd(
    typeof livePricing.priceOverrides[stopsEntry.key] === 'number'
      ? livePricing.priceOverrides[stopsEntry.key]
      : stopsEntry.defaultUsd,
    stopsEntry.key,
    livePricing.itemDiscounts
  );

  const volEntry = VOLUNTEERS_ADDON_MAP[params.extraVolunteers];
  const volUsd = applyServerItemDiscountUsd(
    typeof livePricing.priceOverrides[volEntry.key] === 'number'
      ? livePricing.priceOverrides[volEntry.key]
      : volEntry.defaultUsd,
    volEntry.key,
    livePricing.itemDiscounts
  );

  const projEntry = PROJECTS_ADDON_MAP[params.extraProjects];
  const projUsd = applyServerItemDiscountUsd(
    typeof livePricing.priceOverrides[projEntry.key] === 'number'
      ? livePricing.priceOverrides[projEntry.key]
      : projEntry.defaultUsd,
    projEntry.key,
    livePricing.itemDiscounts
  );

  const monthlySubtotalCents = Math.round((discountedPlanUsd + stopsUsd + volUsd + projUsd) * 100);
  const isAnnual = params.billingCycle === 'annual';
  // 20% off when paid annually (12 months * 0.80)
  const subtotalCents = isAnnual
    ? Math.round(monthlySubtotalCents * 12 * 0.8)
    : monthlySubtotalCents;
  const hasPromoCode =
    typeof params.promoCode === 'string' && params.promoCode.trim().length >= 2;
  const requestedDiscount = hasPromoCode
    ? Math.max(0, Math.round(Number(params.promoDiscountCents ?? 0)))
    : 0;
  const safeDiscountCents = Math.min(
    subtotalCents,
    Number.isFinite(requestedDiscount) ? requestedDiscount : 0
  );
  const finalMonthlyCents = Math.max(0, subtotalCents - safeDiscountCents);

  return {
    planDisplayName,
    billingCycle: isAnnual ? ('annual' as const) : ('monthly' as const),
    hasPromoCode,
    safeDiscountCents,
    finalMonthlyCents,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (req, res, next) => {
    const allowedOrigin = (process.env.CORS_ORIGIN || '*').trim();
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'mivtzah-route' });
  });

  app.get('/api/billing/status', (_req, res) => {
    const square = getSquareConfig();
    res.json({
      googlePay: getGooglePayConfig(),
      square: {
        configured: square.configured,
        environment: square.environment,
        applicationId: square.applicationId,
        locationId: square.locationId,
      },
    });
  });

  app.post('/api/billing/google-pay', async (req, res) => {
    try {
      const authed = await verifyFirebaseIdToken(req);
      if (!authed) {
        res.status(401).json({ error: 'Please sign in before completing payment.' });
        return;
      }

      const body = req.body as {
        plan?: unknown;
        billingCycle?: unknown;
        extraProjects?: unknown;
        extraStopsPerRoute?: unknown;
        extraVolunteers?: unknown;
        promoCode?: unknown;
        promoDiscountCents?: unknown;
        paymentToken?: unknown;
        squareNonce?: unknown;
        paymentMethodType?: unknown;
        cardNetwork?: unknown;
        cardDetails?: unknown;
        testModeConfirm?: unknown;
      };

      const plan =
        typeof body.plan === 'string' && body.plan in DEFAULT_PLAN_PRICES_USD ? body.plan : null;
      if (!plan) {
        res.status(400).json({ error: 'Invalid subscription plan selected.' });
        return;
      }

      const billingCycle: 'monthly' | 'annual' =
        body.billingCycle === 'annual' ? 'annual' : 'monthly';

      const extraProjects = Number(body.extraProjects ?? 0);
      const extraStopsPerRoute = Number(body.extraStopsPerRoute ?? 0);
      const extraVolunteers = Number(body.extraVolunteers ?? 0);

      if (
        !(extraProjects in PROJECTS_ADDON_MAP) ||
        !(extraStopsPerRoute in STOPS_ADDON_MAP) ||
        !(extraVolunteers in VOLUNTEERS_ADDON_MAP)
      ) {
        res.status(400).json({ error: 'Invalid capacity add-on selection.' });
        return;
      }

      const { planDisplayName, finalMonthlyCents } = await computeAuthoritativePlanPrice({
        plan,
        extraProjects,
        extraStopsPerRoute,
        extraVolunteers,
        billingCycle,
      });

      const gpayConfig = getGooglePayConfig();
      const square = getSquareConfig();
      const rawToken = typeof body.paymentToken === 'string' ? body.paymentToken.trim() : '';
      const squareNonce = typeof body.squareNonce === 'string' ? body.squareNonce.trim() : '';
      if (body.paymentMethodType === 'card') {
        res.status(400).json({ error: 'Only Google Pay checkout is enabled.' });
        return;
      }
      const testModeConfirm = Boolean(body.testModeConfirm);
      const cleanLast4 =
        typeof body.cardDetails === 'string'
          ? body.cardDetails.replace(/\D/g, '').slice(-4)
          : '';
      const renewalDays = billingCycle === 'annual' ? 365 : 30;
      const renewalDate = new Date(Date.now() + renewalDays * 24 * 60 * 60 * 1000).toISOString();

      // Real payment charging via Square Payments API when Square credentials are configured
      if (finalMonthlyCents > 0 && square.configured && square.accessToken && square.locationId) {
        if (!squareNonce) {
          res.status(400).json({ error: 'Missing Square payment token. Please try again.' });
          return;
        }
        const squareBaseUrl =
          square.environment === 'production'
            ? 'https://connect.squareup.com'
            : 'https://connect.squareupsandbox.com';

        const sqResp = await fetch(`${squareBaseUrl}/v2/payments`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${square.accessToken}`,
            'Square-Version': '2024-11-20',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            source_id: squareNonce,
            idempotency_key: crypto.randomUUID(),
            location_id: square.locationId,
            autocomplete: true,
            amount_money: {
              amount: finalMonthlyCents,
              currency: 'USD',
            },
            note: `Mivtzah Routes — ${planDisplayName} Plan (${
              billingCycle === 'annual' ? 'Annual · 20% Off' : 'Monthly'
            }) (${authed.email || authed.uid})`.slice(0, 500),
          }),
        });

        const sqData = (await sqResp.json()) as {
          payment?: {
            id?: string;
            status?: string;
            card_details?: {
              card?: {
                card_brand?: string;
                last_4?: string;
              };
            };
          };
          errors?: Array<{ detail?: string; code?: string }>;
        };

        if (!sqResp.ok || !sqData.payment?.id) {
          const msg =
            sqData.errors?.[0]?.detail ||
            'Google Pay payment was declined or could not be processed by Square.';
          res.status(402).json({ error: msg });
          return;
        }

        const sqBrand = sqData.payment.card_details?.card?.card_brand || '';
        const sqLast4 = sqData.payment.card_details?.card?.last_4 || cleanLast4;
        const formattedBrand =
          sqBrand === 'VISA'
            ? 'Visa'
            : sqBrand === 'MASTERCARD'
            ? 'Mastercard'
            : sqBrand === 'AMERICAN_EXPRESS'
            ? 'Amex'
            : sqBrand === 'DISCOVER'
            ? 'Discover'
            : sqBrand || '';

        res.json({
          verified: true,
          mode: 'google_pay',
          environment: gpayConfig.environment,
          status: 'active',
          subscriptionId: `sq_pay_${sqData.payment.id}`,
          plan,
          billingCycle,
          extraProjects,
          extraStopsPerRoute,
          extraVolunteers,
          finalMonthlyCents,
          renewalDate,
          paymentMethodBrand: formattedBrand ? `Google Pay (${formattedBrand})` : 'Google Pay',
          paymentMethodLast4: sqLast4,
        });
        return;
      }

      if (finalMonthlyCents > 0 && gpayConfig.environment === 'PRODUCTION') {
        if (!rawToken) {
          res.status(400).json({ error: 'Missing Google Pay payment token.' });
          return;
        }
        if (gpayConfig.gateway === 'example' || !gpayConfig.gatewayMerchantId) {
          res.status(503).json({
            error:
              'Production Google Pay requires GOOGLE_PAY_MERCHANT_ID, GOOGLE_PAY_GATEWAY, and GOOGLE_PAY_GATEWAY_MERCHANT_ID in Settings > Secrets.',
          });
          return;
        }
      }

      if (finalMonthlyCents > 0 && !rawToken && !testModeConfirm) {
        res.status(400).json({ error: 'Please authorize payment with Google Pay.' });
        return;
      }

      const rawNetwork =
        typeof body.cardNetwork === 'string'
          ? body.cardNetwork.trim().toUpperCase().replace(/[^A-Z0-9 _-]/g, '')
          : '';
      const networkLabel =
        rawNetwork === 'VISA'
          ? 'Visa'
          : rawNetwork === 'MASTERCARD'
          ? 'Mastercard'
          : rawNetwork === 'AMEX'
          ? 'Amex'
          : rawNetwork === 'DISCOVER'
          ? 'Discover'
          : '';
      const paymentMethodBrand =
        finalMonthlyCents === 0
          ? 'Free'
          : networkLabel
          ? `Google Pay (${networkLabel})`.slice(0, 32)
          : 'Google Pay';

      const subscriptionId =
        finalMonthlyCents > 0 ? `sub_gpay_${crypto.randomBytes(8).toString('hex')}` : '';

      res.json({
        verified: true,
        mode: 'google_pay',
        environment: gpayConfig.environment,
        status: finalMonthlyCents > 0 ? 'active' : 'none',
        subscriptionId,
        plan,
        billingCycle,
        extraProjects,
        extraStopsPerRoute,
        extraVolunteers,
        finalMonthlyCents,
        renewalDate: finalMonthlyCents > 0 ? renewalDate : '',
        paymentMethodBrand,
        paymentMethodLast4: cleanLast4,
      });
    } catch (err: unknown) {
      console.error('Google Pay billing error:', err);
      res.status(500).json({ error: 'Payment processing failed. Please try again.' });
    }
  });

  app.post('/api/billing/cancel-subscription', async (req, res) => {
    try {
      const authed = await verifyFirebaseIdToken(req);
      if (!authed) {
        res.status(401).json({ error: 'Please sign in to cancel your subscription.' });
        return;
      }

      const subscriptionId =
        typeof req.body?.subscriptionId === 'string' ? req.body.subscriptionId.trim() : '';
      const canceledAt = new Date().toISOString();

      res.json({
        canceled: true,
        mode: subscriptionId.startsWith('sub_gpay_') ? 'google_pay' : 'sandbox',
        canceledAt,
      });
    } catch (err: unknown) {
      console.error('Cancel subscription error:', err);
      res.status(500).json({ error: 'Unable to cancel subscription right now.' });
    }
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const { message, history, context } = req.body as {
        message?: string;
        history?: ChatHistoryTurn[];
        context?: {
          activeProjectName?: string;
          activeProjectType?: string;
          activeRouteTitle?: string;
          stopsCount?: number;
          checkedInCount?: number;
          role?: string;
        };
      };

      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Please enter a message.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Gemini API key is not configured yet. Please set GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const systemInstruction = [
        'You are the Mivtzah Routes AI Help Assistant, helping Shluchim, dispatchers, and volunteers use Mivtzah Routes.',
        'Current Mivtzah Routes workflow & features:',
        '- Projects-first workspace (no separate My Routes page): Go to Projects and click any Project to open its Routes, Project Contacts, and live Google Map.',
        '- Contacts Directory: Store permanent person details in Contact Lists (Add Contact via Google Places autocomplete or Import CSV). Each contact has 1-tap Mezuzah and Tefillin toggles, Dietary Options (Gluten-Free, Sugar-Free, Nut-Free, Dairy-Free, Vegetarian / Vegan, Cholov Yisroel), and filters — without cluttering contacts with daily-changing visit statuses (visit history stays under Visit Reports). From Contacts, you can add contacts to Contact Lists or Projects only (routes are managed strictly inside Projects).',
        '- Inside a Project: Switch between Routes and Project Contacts tabs. In Project Contacts, add contacts from lists or individuals using Smart Filters (such as Exclude Gluten-Free, Only Gluten-Free, Exclude Has Tefillin, or Exclude Has Mezuzah), then select contacts to Add to a Route in that project or Auto-Divide them into balanced neighborhood routes (with automatic project-wide no-doubles enforcement so no address is visited twice in the same project).',
        '- Duplicating Projects & Copying Routes: Duplicate any Project (copies its settings, project contacts, and all routes/stops with fresh check-ins) from the Projects page or project header. Inside any expanded Route, click Copy to Project to duplicate that route and its stops into any other project (or the same project).',
        '- Route Building & Optimization: Create New Route, click any route card to expand it, set a Start Location (GPS or address), click Optimize from Start / Optimize Fastest, bulk edit stop times, outline Polygon or Radius zones on the map, and configure custom Check-In Fields.',
        '- Do Route & Volunteers: Assign routes to volunteer accounts; volunteers sign into Volunteer Mode to follow turn-by-turn directions and record 1-tap check-ins (Completed, Left by Door, Come Back Later, Moved, gate codes, and custom fields). All reports appear in Volunteers & Reports and History.',
        '- Plans & Billing (Settings -> Plans & Payment): Starters ($0/mo), Small Community ($19/mo), Average Community ($39/mo), Large Community ($79/mo) with 20% off annual billing, paid via Google Pay.',
        'Keep answers practical, concise, friendly, and tailored to the user’s workspace state. Never mention internal admin tools or free grants unless the user role is admin.',
        context
          ? `Current Workspace Context: Role=${context.role || 'shliach'}, Project="${context.activeProjectName || 'None'}" (${context.activeProjectType || 'General'}), Active Route="${context.activeRouteTitle || 'None'}" (${context.checkedInCount ?? 0}/${context.stopsCount ?? 0} stops checked in).`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const trimmedHistory = Array.isArray(history)
        ? history
            .slice(-8)
            .filter((h) => h && (h.role === 'user' || h.role === 'model') && typeof h.text === 'string')
            .map((h) => ({
              role: h.role,
              parts: [{ text: h.text.slice(0, 2000) }],
            }))
        : [];

      const contents = [
        ...trimmedHistory,
        {
          role: 'user' as const,
          parts: [{ text: message.trim().slice(0, 2000) }],
        },
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const reply = response.text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'Assistant returned an empty response. Please try again.' });
        return;
      }

      res.json({ reply });
    } catch (err: unknown) {
      console.error('Gemini chat endpoint error:', err);
      const errMsg = err instanceof Error ? err.message : 'Unable to reach AI assistant right now.';
      const status =
        errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('429')
          ? 429
          : errMsg.includes('PERMISSION_DENIED') || errMsg.includes('API_KEY_INVALID')
          ? 403
          : 500;
      res.status(status).json({ error: errMsg });
    }
  });

  const distPath = path.resolve(__dirname, 'dist');
  const serveStaticDist = () => {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  };

  if (!isProduction) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch {
      serveStaticDist();
    }
  } else {
    serveStaticDist();
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mivtzah Route server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
