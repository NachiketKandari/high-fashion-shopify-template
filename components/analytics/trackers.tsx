"use client";

import type { CollectionViewPayload, ProductPayload } from "@shopify/hydrogen";
import type { MoneyV2 } from "@shopify/hydrogen/storefront-api-types";
import { usePathname } from "next/navigation";
import { use, useEffect, useRef, useSyncExternalStore } from "react";

import { isAnalyticsCart, redactSearchTerm, toAnalyticsPagePath } from "@/lib/analytics";
import { AnalyticsEvent, getAnalytics } from "@/lib/analytics/client";
import { useCart } from "@/lib/cart/client";
import { CONSENT_EVENT, readConsent } from "@/lib/consent";
import type { ProductDetails, ProductVariant } from "@/lib/product/types";

function subscribeConsent(onChange: () => void) {
  window.addEventListener(CONSENT_EVENT, onChange);
  return () => window.removeEventListener(CONSENT_EVENT, onChange);
}

function getConsentSnapshot() {
  return readConsent();
}

function getServerConsentSnapshot() {
  return null;
}

// Nothing publishes before Allow All, so the Hydrogen bus has no pre-consent events to replay.
export function useHasAnalyticsConsent(): boolean {
  return (
    useSyncExternalStore(subscribeConsent, getConsentSnapshot, getServerConsentSnapshot) === "all"
  );
}

export function CartViewedTracker() {
  const hasConsent = useHasAnalyticsConsent();
  const cartState = useCart((state) => state);
  const trackedRef = useRef(false);

  useEffect(() => {
    if (!hasConsent || cartState.loading || trackedRef.current) return;
    const cart = isAnalyticsCart(cartState.data) ? cartState.data : null;
    getAnalytics()?.publish(AnalyticsEvent.CART_VIEWED, { cart });
    trackedRef.current = true;
  }, [cartState.data, cartState.loading, hasConsent]);
  return null;
}

export function CollectionViewedTracker({
  collection,
}: {
  collection: CollectionViewPayload["collection"];
}) {
  const hasConsent = useHasAnalyticsConsent();
  const { handle, id } = collection;
  const trackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!hasConsent) return;
    const key = `${id}:${handle}`;
    if (trackedRef.current === key) return;
    trackedRef.current = key;
    getAnalytics()?.publish(AnalyticsEvent.COLLECTION_VIEWED, { collection: { handle, id } });
  }, [handle, hasConsent, id]);
  return null;
}

export function PageViewedTracker() {
  const hasConsent = useHasAnalyticsConsent();
  const pathname = usePathname();
  const pagePath = toAnalyticsPagePath(pathname ?? "");
  const trackedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!hasConsent || !pagePath) return;
    if (trackedRef.current === pagePath) return;
    trackedRef.current = pagePath;
    getAnalytics()?.publish(AnalyticsEvent.PAGE_VIEWED, {
      url: `${window.location.origin}${pagePath}`,
    });
  }, [hasConsent, pagePath]);
  return null;
}

export function ProductViewedTracker({
  product,
  variantPromise,
}: {
  product: Pick<ProductDetails, "handle" | "id" | "productType" | "title" | "vendor">;
  variantPromise: Promise<ProductVariant | undefined>;
}) {
  const hasConsent = useHasAnalyticsConsent();
  const variant = use(variantPromise);
  const trackedHandleRef = useRef<string | null>(null);

  useEffect(() => {
    if (!hasConsent || !variant || trackedHandleRef.current === product.handle) return;
    const payload: ProductPayload = {
      id: product.id,
      price: variant.price as MoneyV2,
      productType: product.productType,
      quantity: 1,
      title: product.title,
      variantId: variant.id,
      variantTitle: variant.title,
      vendor: product.vendor ?? "",
    };
    getAnalytics()?.publish(AnalyticsEvent.PRODUCT_VIEWED, { products: [payload] });
    trackedHandleRef.current = product.handle;
  }, [hasConsent, product, variant]);
  return null;
}

export function SearchViewedTracker({ searchTerm }: { searchTerm: string }) {
  const hasConsent = useHasAnalyticsConsent();
  const redactedTerm = redactSearchTerm(searchTerm);
  const trackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!hasConsent || !redactedTerm || trackedRef.current === redactedTerm) return;
    trackedRef.current = redactedTerm;
    getAnalytics()?.publish(AnalyticsEvent.SEARCH_VIEWED, { searchTerm: redactedTerm });
  }, [hasConsent, redactedTerm]);
  return null;
}
