"use client";

import { GoogleTagManager } from "@next/third-parties/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { isValidGaMeasurementId, isValidGtmId, toAnalyticsPagePath } from "@/lib/analytics";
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

function GaPageviewAnnouncer({ sendInitialPageView }: { sendInitialPageView: boolean }) {
  const pathname = usePathname();
  const pagePath = toAnalyticsPagePath(pathname ?? "");
  const initialPathRef = useRef<string | null>(null);
  const sentPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pagePath) return;
    initialPathRef.current ??= pagePath;
    const isInitialPage = sentPathRef.current === null && pagePath === initialPathRef.current;
    if (isInitialPage && !sendInitialPageView) return;
    if (sentPathRef.current === pagePath) return;
    sentPathRef.current = pagePath;
    pushGaEvent("page_view", {
      page_location: `${window.location.origin}${pagePath}`,
      page_path: pagePath,
    });
  }, [pagePath, sendInitialPageView]);

  return null;
}

export function ConsentAwareAnalytics({ gaMeasurementId, gtmId }: ConsentAwareAnalyticsProps) {
  const consent = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (consent !== "all") return null;

  const validGtmId = isValidGtmId(gtmId) ? gtmId : undefined;
  const validGaMeasurementId = isValidGaMeasurementId(gaMeasurementId)
    ? gaMeasurementId
    : undefined;

  return (
    <>
      {shopConfig.analytics.vercel.isEnabled && <Analytics />}
      {shopConfig.analytics.speedInsights.isEnabled && <SpeedInsights />}
      {/* GTM owns the GA4 page view when configured; the direct tag would double-count it. */}
      {validGtmId ? (
        <GoogleTagManager gtmId={validGtmId} />
      ) : validGaMeasurementId ? (
        <>
          {/* The direct tag's automatic page view would send private paths and query strings. */}
          <Script id="_next-ga-init" strategy="afterInteractive">
            {`window.dataLayer = window.dataLayer || [];
function gtag(){window.dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${validGaMeasurementId}', { send_page_view: false });`}
          </Script>
          <Script
            id="_next-ga"
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(validGaMeasurementId)}`}
            strategy="afterInteractive"
          />
        </>
      ) : null}
      {validGtmId || validGaMeasurementId ? (
        <GaPageviewAnnouncer sendInitialPageView={!validGtmId} />
      ) : null}
    </>
  );
}
