export type GooglePayEnvironment = 'TEST' | 'PRODUCTION';

export interface GooglePayRuntimeConfig {
  environment: GooglePayEnvironment;
  merchantId?: string;
  merchantName: string;
  gateway: string;
  gatewayMerchantId?: string;
}

export interface GooglePayCardInfo {
  cardDetails?: string;
  cardNetwork?: string;
}

export interface GooglePayPaymentData {
  apiVersion: number;
  apiVersionMinor: number;
  paymentMethodData: {
    type: string;
    description?: string;
    info?: GooglePayCardInfo;
    tokenizationData?: {
      type: string;
      token: string;
    };
  };
}

export interface GooglePayButtonOptions {
  onClick: () => void;
  allowedPaymentMethods?: unknown[];
  buttonColor?: 'default' | 'black' | 'white';
  buttonType?: 'buy' | 'donate' | 'plain' | 'pay' | 'subscribe' | 'checkout' | 'order';
  buttonSizeMode?: 'static' | 'fill';
  buttonRadius?: number;
}

export interface GooglePaymentsClient {
  isReadyToPay: (request: Record<string, unknown>) => Promise<{ result: boolean }>;
  loadPaymentData: (request: Record<string, unknown>) => Promise<GooglePayPaymentData>;
  createButton: (options: GooglePayButtonOptions) => HTMLElement;
}

declare global {
  interface Window {
    google?: {
      payments?: {
        api?: {
          PaymentsClient: new (options: {
            environment: GooglePayEnvironment;
          }) => GooglePaymentsClient;
        };
      };
    };
  }
}

const GOOGLE_PAY_SCRIPT_SRC = 'https://pay.google.com/gp/p/js/pay.js';

const BASE_CARD_PAYMENT_METHOD = {
  type: 'CARD',
  parameters: {
    allowedAuthMethods: ['PAN_ONLY', 'CRYPTOGRAM_3DS'],
    allowedCardNetworks: ['AMEX', 'DISCOVER', 'MASTERCARD', 'VISA'],
  },
};

export function waitForGooglePaySdk(timeoutMs = 5000): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.payments?.api?.PaymentsClient) {
    return Promise.resolve(true);
  }

  // Ensure script tag exists if not yet loaded
  const existing = document.querySelector(`script[src="${GOOGLE_PAY_SCRIPT_SRC}"]`);
  if (!existing) {
    const script = document.createElement('script');
    script.src = GOOGLE_PAY_SCRIPT_SRC;
    script.async = true;
    document.head.appendChild(script);
  }

  return new Promise<boolean>((resolve) => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (window.google?.payments?.api?.PaymentsClient) {
        window.clearInterval(timer);
        resolve(true);
        return;
      }
      if (Date.now() - started >= timeoutMs) {
        window.clearInterval(timer);
        resolve(false);
      }
    }, 100);
  });
}

export function buildIsReadyToPayRequest(): Record<string, unknown> {
  return {
    apiVersion: 2,
    apiVersionMinor: 0,
    allowedPaymentMethods: [BASE_CARD_PAYMENT_METHOD],
  };
}

export function buildTokenizationSpecification(
  config: GooglePayRuntimeConfig
): Record<string, unknown> {
  return {
    type: 'PAYMENT_GATEWAY',
    parameters: {
      gateway: config.gateway || 'example',
      gatewayMerchantId: config.gatewayMerchantId || 'exampleGatewayMerchantId',
    },
  };
}

export function buildGooglePayPaymentDataRequest(params: {
  config: GooglePayRuntimeConfig;
  amountUsdString: string;
  label: string;
}): Record<string, unknown> {
  const { config, amountUsdString, label } = params;
  const cardPaymentMethod = {
    ...BASE_CARD_PAYMENT_METHOD,
    tokenizationSpecification: buildTokenizationSpecification(config),
  };

  const merchantInfo: Record<string, string> = {
    merchantName: config.merchantName || 'Mivtzah Routes',
  };
  if (config.merchantId) {
    merchantInfo.merchantId = config.merchantId;
  }

  return {
    apiVersion: 2,
    apiVersionMinor: 0,
    allowedPaymentMethods: [cardPaymentMethod],
    transactionInfo: {
      totalPriceStatus: 'FINAL',
      totalPriceLabel: label,
      totalPrice: amountUsdString,
      currencyCode: 'USD',
      countryCode: 'US',
    },
    merchantInfo,
  };
}

export function createGooglePaymentsClient(
  environment: GooglePayEnvironment
): GooglePaymentsClient | null {
  const ClientCtor = window.google?.payments?.api?.PaymentsClient;
  if (!ClientCtor) return null;
  return new ClientCtor({ environment });
}
