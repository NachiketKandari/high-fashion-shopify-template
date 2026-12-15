"use client";

import { GoogleAnalytics, GoogleTagManager } from "@next/third-parties/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { pushGaEvent } from "@/lib/analytics/client";
import { shopConfig } from "@/lib/config";
import { CONSENT_EVENT, readConsent, type ConsentChoice } from "@/lib/consent";

interface ConsentAwareAnalyticsProps {
  gaMeasurementId?: string;
  gtmId?: string;
}

function subscribe(onChange: () => void) {
  window.addEventListener(CONSENT_EVENT, onChange);
  return () => window.removeEventListener(CONSENT_EVENT, onChange);
}

function getSnapshot(): ConsentChoice | null {
  return readConsent();
}

function getServerSnapshot(): ConsentChoice | null {
  return null;
}

function GaPageviewAnnouncer() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const initialPathRef = useRef<string | null>(null);
  const hasSentRef = useRef(false);

  useEffect(() => {
    const pagePath = search ? `${pathname}?${search}` : pathname;
    initialPathRef.current ??= pagePath;
    if (!hasSentRef.current && pagePath === initialPathRef.current) return;
    hasSentRef.current = true;
    pushGaEvent("page_view", {
      page_location: window.location.href,
      page_path: pagePath,
    });
  }, [pathname, search]);

  return null;
}

export function ConsentAwareAnalytics({ gaMeasurementId, gtmId }: ConsentAwareAnalyticsProps) {
  const consent = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (consent !== "all") return null;

  return (
    <>
      {shopConfig.analytics.vercel.isEnabled && <Analytics />}
      {shopConfig.analytics.speedInsights.isEnabled && <SpeedInsights />}
      {/* GTM owns the GA4 page view when configured; the direct tag would double-count it. */}
      {gtmId ? (
        <GoogleTagManager gtmId={gtmId} />
      ) : gaMeasurementId ? (
        <GoogleAnalytics gaId={gaMeasurementId} />
      ) : null}
      {gtmId || gaMeasurementId ? <GaPageviewAnnouncer /> : null}
    </>
  );
}
