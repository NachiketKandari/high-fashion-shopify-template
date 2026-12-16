export const CONSENT_COOKIE = "lorem-ipsum-consent";
export const CONSENT_EVENT = "lorem-ipsum-consent-change";

export type ConsentChoice = "all" | "essential";

const MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

function consentFromCookieString(cookieString: string): ConsentChoice | null {
  const entry = cookieString
    .split(";")
    .map((row) => row.trim())
    .find((row) => row.startsWith(`${CONSENT_COOKIE}=`));
  const value = entry?.slice(entry.indexOf("=") + 1);
  return value === "all" || value === "essential" ? value : null;
}

export function readConsent(): ConsentChoice | null {
  if (typeof document === "undefined") return null;
  return consentFromCookieString(document.cookie);
}

export function readConsentFromCookieHeader(
  cookieHeader: string | null | undefined,
): ConsentChoice | null {
  return cookieHeader ? consentFromCookieString(cookieHeader) : null;
}

export function writeConsent(choice: ConsentChoice) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${choice}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
  window.dispatchEvent(new Event(CONSENT_EVENT));
}
