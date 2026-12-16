import { getCartId, handleShopifyRoutes } from "@shopify/hydrogen";
import {
  createCustomerAccountServerHandlers,
  CUSTOMER_ACCOUNT_AUTHORIZE_PATH,
  CUSTOMER_ACCOUNT_LOGIN_PATH,
  CUSTOMER_ACCOUNT_LOGOUT_PATH,
  CUSTOMER_ACCOUNT_REFRESH_PATH,
} from "@shopify/hydrogen/customer-account";
import { NextResponse, type NextRequest } from "next/server";

import {
  createCustomerRequestContext,
  createCustomerSessionManager,
  forwardCustomerRefreshAttempt,
  getCustomerRequestOrigin,
  getHydrogenCustomerSession,
} from "@/lib/auth/request";
import { getCheckoutSnapshot, isCartPaid } from "@/lib/cart/paid/server";
import {
  cartHandlers,
  createCustomerCartHandlers,
  syncCartBuyerIdentity,
} from "@/lib/cart/request";
import { getRefinedCollectionPath, isRefinedCollectionPath } from "@/lib/collections";
import { shopConfig } from "@/lib/config";
import { getMarkdownRewritePath } from "@/lib/markdown/representation";
import { predictiveSearchHandlers } from "@/lib/search/request";
import {
  fetchCartLines,
  removeCartLines,
  updateCartLineQuantity,
} from "@/lib/shopify/operations/cart/server";
import { SHOPIFY_ROUTE_TEMPLATES } from "@/lib/shopify/routing";
import { createRequestStorefrontClient } from "@/lib/shopify/storefront/server";

const AUTH_PATHS = new Set<string>([
  CUSTOMER_ACCOUNT_AUTHORIZE_PATH,
  CUSTOMER_ACCOUNT_LOGIN_PATH,
  CUSTOMER_ACCOUNT_LOGOUT_PATH,
  CUSTOMER_ACCOUNT_REFRESH_PATH,
]);

export async function proxy(request: NextRequest): Promise<Response> {
  const pathname = request.nextUrl.pathname;
  const isHttpsRequest = new URL(getCustomerRequestOrigin(request)).protocol === "https:";
  const requestContext = createCustomerRequestContext(request);
  const isAuthPath = shopConfig.auth.isEnabled && AUTH_PATHS.has(pathname);
  const customerSession =
    isAuthPath || (shopConfig.auth.isEnabled && pathname === "/api/cart")
      ? await getHydrogenCustomerSession()
      : undefined;

  const routeOptions = {
    request,
    requestContext,
    routeTemplates: SHOPIFY_ROUTE_TEMPLATES,
    storefrontClient: createRequestStorefrontClient(requestContext),
  };
  const cartId = getCartId({ cookie: request.headers.get("cookie") ?? undefined });
  const expireCart =
    cartId && !isAuthPath ? await reconcilePaidCart(cartId, routeOptions.storefrontClient) : false;

  if (!expireCart && pathname === "/api/cart" && request.method === "POST" && cartId) {
    await syncCartBuyerIdentity(routeOptions.storefrontClient, cartId);
  }
  const shopifyRoute = await (customerSession
    ? handleShopifyRoutes({
        ...routeOptions,
        handlers: customerHandlers(customerSession, isAuthPath),
        sessionManager: createCustomerSessionManager(request),
      })
    : handleShopifyRoutes({ ...routeOptions, handlers: [cartHandlers, predictiveSearchHandlers] }));
  if (shopifyRoute) {
    if (expireCart && pathname === "/api/cart" && request.method === "GET") {
      return Response.json(
        { cart: null },
        {
          headers: {
            "cache-control": "private, no-store, max-age=0, must-revalidate",
            "set-cookie": expiredCartCookie(isHttpsRequest),
          },
        },
      );
    }
    secureCartCookie(shopifyRoute.headers, isHttpsRequest);
    if (expireCart) shopifyRoute.headers.append("set-cookie", expiredCartCookie(isHttpsRequest));
    return shopifyRoute;
  }
  if (isRefinedCollectionPath(pathname)) return new Response("Not Found", { status: 404 });

  const headers = requestContext.getForwardedRequestHeaders();
  if (expireCart) stripCartCookie(headers);

  const rewritePath =
    getMarkdownRewritePath(request) ?? getRefinedCollectionPath(pathname, request.nextUrl.search);
  const response = rewritePath
    ? NextResponse.rewrite(new URL(`${rewritePath}${request.nextUrl.search}`, request.url), {
        request: { headers },
      })
    : NextResponse.next({
        request: { headers: forwardCustomerRefreshAttempt(request.nextUrl, headers) },
      });
  if (expireCart) response.headers.append("set-cookie", expiredCartCookie(isHttpsRequest));
  requestContext.applyResponseHeaders(response.headers);
  secureCartCookie(response.headers, isHttpsRequest);
  return response;
}

function expiredCartCookie(isSecure: boolean): string {
  return `cart=; Path=/; SameSite=Lax; Max-Age=0${isSecure ? "; Secure" : ""}`;
}

// Hydrogen intentionally leaves its cart cookie readable by Shopify's standard-actions script;
// Secure still keeps the token off plaintext transport without adding HttpOnly.
function secureCartCookie(headers: Headers, isSecure: boolean): void {
  if (!isSecure) return;
  const cookies = headers.getSetCookie();
  if (!cookies.some((cookie) => /^cart=/i.test(cookie))) return;
  headers.delete("set-cookie");
  for (const cookie of cookies) {
    headers.append(
      "set-cookie",
      /^cart=/i.test(cookie) && !/;\s*Secure\b/i.test(cookie) ? `${cookie}; Secure` : cookie,
    );
  }
}

// Returns true only when every current line was bought; lines added after the snapshot stay in the cart.
async function reconcilePaidCart(
  cartId: string,
  storefrontClient: ReturnType<typeof createRequestStorefrontClient>,
): Promise<boolean> {
  if (!(await isCartPaid(cartId))) return false;

  const snapshot = await getCheckoutSnapshot(cartId);
  if (!snapshot) return false;

  let currentLines: { id: string; quantity: number }[] | null;
  try {
    currentLines = await fetchCartLines(storefrontClient, cartId);
  } catch (error) {
    console.error("Paid cart could not be read; leaving it intact", error);
    return false;
  }
  if (currentLines === null || currentLines.length === 0) return true;

  const snapshotByLineId = new Map(snapshot.lines.map((line) => [line.id, line.quantity]));
  const removals: string[] = [];
  const quantityUpdates: { id: string; quantity: number }[] = [];
  let hasUnboughtLines = false;

  for (const line of currentLines) {
    const boughtQuantity = snapshotByLineId.get(line.id);
    if (boughtQuantity === undefined) {
      hasUnboughtLines = true;
      continue;
    }

    const unboughtQuantity = line.quantity - boughtQuantity;
    if (unboughtQuantity > 0) {
      hasUnboughtLines = true;
      quantityUpdates.push({ id: line.id, quantity: unboughtQuantity });
    } else {
      removals.push(line.id);
    }
  }

  if (!hasUnboughtLines) return true;

  try {
    if (removals.length) {
      const error = await removeCartLines(storefrontClient, cartId, removals);
      if (error) throw new Error(error);
    }
    for (const update of quantityUpdates) {
      const error = await updateCartLineQuantity(
        storefrontClient,
        cartId,
        update.id,
        update.quantity,
      );
      if (error) throw new Error(error);
    }
  } catch (error) {
    // Failing closed keeps a line or quantity that may not have been bought.
    console.error("Paid cart could not be reduced to its unbought lines", error);
  }
  return false;
}

function stripCartCookie(headers: Headers): void {
  const cookie = headers.get("cookie");
  if (!cookie) return;

  const remaining = cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith("cart="))
    .join("; ");
  if (remaining) headers.set("cookie", remaining);
  else headers.delete("cookie");
}

function customerHandlers(
  customerSession: Awaited<ReturnType<typeof getHydrogenCustomerSession>>,
  isAuthPath: boolean,
) {
  const cart = createCustomerCartHandlers(customerSession);
  if (!isAuthPath) return [cart, predictiveSearchHandlers];

  const auth = createCustomerAccountServerHandlers({
    cartServerHandlers: cart,
    customerSession,
    defaultPostLoginRedirectPathname: "/account",
    loginFailedRedirectPath: "/account/sign-in-failed",
    origin: getCustomerRequestOrigin,
    postLogoutRedirectUri: "/",
  });
  return [auth, cart, predictiveSearchHandlers];
}

export const config = {
  matcher: [
    // Only named static and metadata files skip the proxy: Shopify's dotted routes and `.md` mirrors must still match.
    "/((?!_next/static|_next/image|_next/data|_vercel|eve(?:/|$)|_eve_internal(?:/|$)|agent/ucp-profile\\.json$|apple-icon\\.png$|favicon\\.ico$|icon\\.svg$|icons/|llms\\.txt$|manifest\\.webmanifest$|og-default\\.png$|robots\\.txt$|sitemap\\.xml$|sitemap/).*)",
  ],
};
