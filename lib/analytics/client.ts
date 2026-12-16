"use client";

import {
  AnalyticsEvent,
  type ConsentPreferences,
  type StorefrontAnalytics,
  type StorefrontAnalyticsDestination,
} from "@shopify/hydrogen";

import {
  gaCartParams,
  gaListParams,
  gaProductAddedParams,
  gaProductRemovedParams,
  gaSearchParams,
  gaViewItemParams,
  isValidGaMeasurementId,
  isValidGtmId,
} from "@/lib/analytics";
import { CONSENT_EVENT, readConsent } from "@/lib/consent";

export { AnalyticsEvent };

let analytics: StorefrontAnalytics | null = null;

export function addAnalyticsDestination(destination: StorefrontAnalyticsDestination): () => void {
  return getAnalytics()?.addDestination(destination) ?? (() => {});
}

export function getAnalytics(): StorefrontAnalytics | null {
  if (typeof window === "undefined") return null;
  if (analytics) return analytics;
  analytics = window.Shopify?.analytics ?? null;
  return analytics;
}

type GaWindow = {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

type ShopifyWindow = Window & {
  Shopify?: {
    customerPrivacy?: {
      setTrackingConsent: (preferences: ConsentPreferences) => void;
    };
  };
};

function consentPreferences(choice: "all" | "essential"): ConsentPreferences {
  return choice === "all"
    ? { analytics: true, marketing: true, preferences: true, sale_of_data: false }
    : { analytics: false, marketing: false, preferences: false, sale_of_data: false };
}

let consentSyncListening = false;

function applyConsentToShopify() {
  const choice = readConsent();
  if (!choice) return;
  (window as ShopifyWindow).Shopify?.customerPrivacy?.setTrackingConsent(
    consentPreferences(choice),
  );
}

function ensureConsentSync() {
  if (consentSyncListening) return;
  consentSyncListening = true;
  window.addEventListener(CONSENT_EVENT, applyConsentToShopify);
}

export function syncShopifyConsent(): Promise<void> {
  ensureConsentSync();
  return new Promise((resolve) => {
    if (readConsent()) {
      applyConsentToShopify();
      resolve();
      return;
    }
    const onChoice = () => {
      if (!readConsent()) return;
      window.removeEventListener(CONSENT_EVENT, onChoice);
      applyConsentToShopify();
      resolve();
    };
    window.addEventListener(CONSENT_EVENT, onChoice);
  });
}

export function pushGaEvent(name: string, params: Record<string, unknown>) {
  if (typeof window === "undefined" || readConsent() !== "all") return;
  const gtmId = isValidGtmId(process.env.NEXT_PUBLIC_GTM_ID)
    ? process.env.NEXT_PUBLIC_GTM_ID
    : undefined;
  const gaId = isValidGaMeasurementId(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID)
    ? process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
    : undefined;
  if (!gtmId && !gaId) return;

  const gaWindow = window as unknown as GaWindow;
  gaWindow.dataLayer ??= [];

  if (gtmId) {
    const { currency, items, value, ...rest } = params;
    if (Array.isArray(items)) {
      gaWindow.dataLayer.push({
        event: name,
        ecommerce: {
          ...(typeof currency === "string" ? { currency } : {}),
          items,
          ...(typeof value === "number" ? { value } : {}),
        },
        ...rest,
      });
    } else {
      gaWindow.dataLayer.push({ event: name, ...params });
    }
    return;
  }

  gaWindow.gtag ??= (...args: unknown[]) => {
    gaWindow.dataLayer?.push(args);
  };
  gaWindow.gtag("event", name, params);
}

const gaDestination: StorefrontAnalyticsDestination = {
  name: "ga4",
  setup({ subscribe }) {
    subscribe(AnalyticsEvent.PRODUCT_VIEWED, (payload) => {
      pushGaEvent("view_item", gaViewItemParams(payload));
    });
    subscribe(AnalyticsEvent.COLLECTION_VIEWED, (payload) => {
      pushGaEvent("view_item_list", gaListParams(payload));
    });
    subscribe(AnalyticsEvent.SEARCH_VIEWED, (payload) => {
      pushGaEvent("search", gaSearchParams(payload));
    });
    subscribe(AnalyticsEvent.CART_VIEWED, (payload) => {
      pushGaEvent("view_cart", gaCartParams(payload.cart));
    });
    subscribe(AnalyticsEvent.PRODUCT_ADD_TO_CART, (payload) => {
      pushGaEvent("add_to_cart", gaProductAddedParams(payload));
    });
    subscribe(AnalyticsEvent.PRODUCT_REMOVED_FROM_CART, (payload) => {
      pushGaEvent("remove_from_cart", gaProductRemovedParams(payload));
    });
  },
};

export function registerGaDestination(): () => void {
  if (typeof window === "undefined" || readConsent() !== "all") return () => {};
  if (
    !isValidGtmId(process.env.NEXT_PUBLIC_GTM_ID) &&
    !isValidGaMeasurementId(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID)
  ) {
    return () => {};
  }

  let remove: (() => void) | null = null;
  const deadline = Date.now() + 15_000;
  const timer = window.setInterval(() => {
    const bus = getAnalytics();
    if (bus) {
      window.clearInterval(timer);
      remove = bus.addDestination(gaDestination);
    } else if (Date.now() >= deadline) {
      window.clearInterval(timer);
    }
  }, 250);

  return () => {
    window.clearInterval(timer);
    remove?.();
  };
}
