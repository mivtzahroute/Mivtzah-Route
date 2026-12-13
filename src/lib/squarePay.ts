export type SquareEnvironment = 'sandbox' | 'production';

export interface SquareRuntimeConfig {
  configured: boolean;
  environment: SquareEnvironment;
  applicationId?: string;
  locationId?: string;
}

export interface SquareTokenizeResult {
  status: string;
  token?: string;
  details?: {
    card?: {
      brand?: string;
      last4?: string;
    };
  };
  errors?: Array<{ message?: string; field?: string }>;
}

export interface SquareCardInstance {
  attach: (selectorOrElement: string | HTMLElement) => Promise<void>;
  tokenize: () => Promise<SquareTokenizeResult>;
  destroy?: () => Promise<void>;
}

export interface SquareGooglePayInstance {
  attach: (selectorOrElement: string | HTMLElement, options?: Record<string, unknown>) => Promise<void>;
  tokenize: () => Promise<SquareTokenizeResult>;
  destroy?: () => Promise<void>;
}

export interface SquarePaymentsInstance {
  card: (options?: Record<string, unknown>) => Promise<SquareCardInstance>;
  paymentRequest: (options: {
    countryCode: string;
    currencyCode: string;
    total: { amount: string; label: string };
  }) => unknown;
  googlePay: (paymentRequest: unknown) => Promise<SquareGooglePayInstance>;
}

declare global {
  interface Window {
    Square?: {
      payments: (applicationId: string, locationId: string) => SquarePaymentsInstance;
    };
  }
}

export function waitForSquareSdk(
  environment: SquareEnvironment,
  timeoutMs = 7000
): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Square?.payments) {
    return Promise.resolve(true);
  }

  const scriptSrc =
    environment === 'production'
      ? 'https://web.squarecdn.com/v1/square.js'
      : 'https://sandbox.web.squarecdn.com/v1/square.js';

  const existing = document.querySelector(`script[src="${scriptSrc}"]`);
  if (!existing) {
    const script = document.createElement('script');
    script.src = scriptSrc;
    script.async = true;
    document.head.appendChild(script);
  }

  return new Promise<boolean>((resolve) => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (window.Square?.payments) {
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
