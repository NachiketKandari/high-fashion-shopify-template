"use client";

import type { ConsentConfig, ShopifyScriptsI18n, ShopifyScriptsShop } from "@shopify/hydrogen";
import { ShopifyScripts, useCartAnalytics } from "@shopify/hydrogen/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useSyncExternalStore } from "react";

import { PageViewedTracker, useHasAnalyticsConsent } from "@/components/analytics/trackers";
import { registerGaDestination, syncShopifyConsent } from "@/lib/analytics/client";
import { useCart } from "@/lib/cart/client";
import { shopConfig } from "@/lib/config";
import { SHOPIFY_ROUTE_TEMPLATES } from "@/lib/shopify/routing";

interface ShopifyScriptsTrackerProps {
  gaEnabled?: boolean;
  i18n: ShopifyScriptsI18n;
  shop: ShopifyScriptsShop;
}

const subscribeNoop = () => () => {};

// Trackers must mount after hydration so the analytics bus script has run.
function AnalyticsReady({ children }: { children: ReactNode }) {
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  return isHydrated ? children : null;
}

function ConfirmedCartAnalytics() {
  useCartAnalytics();
  return null;
}

// The tracker diffs against its initial snapshot; subscribing before the seeded cart arrives reports its lines as additions.
function CartAnalyticsTracker() {
  const hasConsent = useHasAnalyticsConsent();
  const cartReady = useCart((state) => !state.loading);
  return hasConsent && cartReady ? <ConfirmedCartAnalytics /> : null;
}

function GaDestinationRegistrar() {
  const hasConsent = useHasAnalyticsConsent();
  useEffect(() => {
    if (!hasConsent) return;
    return registerGaDestination();
  }, [hasConsent]);
  return null;
}

export function ShopifyScriptsTracker({ gaEnabled, i18n, shop }: ShopifyScriptsTrackerProps) {
  const router = useRouter();
  const { consent: consentConfig } = shopConfig.analytics.shopify;
  const consent: ConsentConfig = consentConfig.isEnabled
    ? consentConfig.mode === "custom-banner"
      ? { mode: "custom-banner", setup: syncShopifyConsent }
      : { mode: consentConfig.mode }
    : { mode: "no-banner" };

  return (
    <>
      {/* Shopify's hosted privacy banner still reads the Liquid token fallback in headless stores. */}
      <script id="shopify-features" type="application/json">
        {JSON.stringify({
          accessToken: process.env.NEXT_PUBLIC_SHOPIFY_STOREFRONT_ACCESS_TOKEN,
        })}
      </script>
      <ShopifyScripts
        analytics={{ channel: "headless" }}
        consent={consent}
        i18n={i18n}
        navigate={(url) => router.push(url)}
        routes={SHOPIFY_ROUTE_TEMPLATES}
        shop={shop}
        shopifyAnalytics={shopConfig.analytics.shopify.isEnabled}
        webMcp={shopConfig.shopify.webmcp.isEnabled}
      />
      <AnalyticsReady>
        <PageViewedTracker />
        <CartAnalyticsTracker />
        {gaEnabled ? <GaDestinationRegistrar /> : null}
      </AnalyticsReady>
    </>
  );
}
