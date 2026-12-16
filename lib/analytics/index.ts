import type {
  AnalyticsCart,
  AnalyticsCartLine,
  CartLineUpdatePayload,
  CollectionViewPayload,
  ProductPayload,
  ProductViewPayload,
  SearchViewPayload,
} from "@shopify/hydrogen";
import type { MoneyV2 } from "@shopify/hydrogen/storefront-api-types";

export type GaCartParams = {
  currency?: string;
  items: GaItem[];
  value: number;
};

export type GaItem = {
  item_brand?: string;
  item_category?: string;
  item_id: string;
  item_name: string;
  item_variant?: string;
  price: number;
  quantity: number;
};

export type GaListParams = {
  item_list_id?: string;
  item_list_name?: string;
};

export type GaSearchParams = {
  search_term: string;
};

const GA_MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]+$/;
const GTM_ID_PATTERN = /^GTM-[A-Z0-9]+$/;

export function isValidGaMeasurementId(value: string | undefined): value is string {
  return Boolean(value && GA_MEASUREMENT_ID_PATTERN.test(value));
}

export function isValidGtmId(value: string | undefined): value is string {
  return Boolean(value && GTM_ID_PATTERN.test(value));
}

// Private account, return, and checkout-adjacent paths never become analytics page views.
const PRIVATE_ANALYTICS_PATHS = ["/account", "/api", "/checkout", "/login", "/returns", "/track"];

export function toAnalyticsPagePath(value: string): string | null {
  if (!value.startsWith("/") || value.includes("\\")) return null;
  try {
    const parsed = new URL(value, "https://storefront.invalid");
    // Decode only for the private-route check; return the encoded pathname so an encoded
    // `?` or `#` stays inside its segment instead of becoming real delimiters downstream.
    const pathname = decodeURIComponent(parsed.pathname);
    if (pathname.startsWith("//")) return null;
    const lowerPathname = pathname.toLowerCase();
    if (
      PRIVATE_ANALYTICS_PATHS.some(
        (prefix) => lowerPathname === prefix || lowerPathname.startsWith(`${prefix}/`),
      )
    ) {
      return null;
    }
    return parsed.pathname;
  } catch {
    return null;
  }
}

export function redactSearchTerm(term: string): string {
  return term
    .trim()
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]")
    .replace(/https?:\/\/\S+/gi, "[redacted]")
    .replace(/\bwww\.\S+/gi, "[redacted]")
    .replace(
      /\b(?:token|secret|password|passwd|pwd|api[_-]?key|access[_-]?key)\s*=\s*\S+/gi,
      "[redacted]",
    )
    .replace(/\S+\?\S*/g, "[redacted]")
    .replace(
      /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|io|net|org|co|shop|store|ai|dev)(?:\/\S*)?/gi,
      "[redacted]",
    )
    .replace(/\+?\d[\d\s().-]{6,}\d/g, "[redacted]")
    .slice(0, 100);
}

function parseAmount(amount: string): number {
  const value = Number.parseFloat(amount);
  return Number.isFinite(value) ? value : 0;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function toItemId(id: string): string {
  return id.split("/").pop() ?? id;
}

export function gaCartParams(cart: AnalyticsCart | null): GaCartParams {
  const items = (cart?.lines.nodes ?? []).map((line) => gaItemFromCartLine(line, line.quantity));
  const subtotal = cart?.cost?.subtotalAmount as MoneyV2 | undefined;
  const value = subtotal?.amount
    ? parseAmount(subtotal.amount)
    : roundMoney(items.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const currency = subtotal?.currencyCode ?? cart?.cost?.totalAmount?.currencyCode;
  return {
    ...(currency ? { currency } : {}),
    items,
    value: roundMoney(value),
  };
}

function linePrice(line: AnalyticsCartLine): { amount: string; currencyCode?: string } | undefined {
  const lineCost = (line as unknown as { cost?: { amountPerQuantity?: MoneyV2 } }).cost
    ?.amountPerQuantity;
  return lineCost ?? line.merchandise.price;
}

export function gaItemFromCartLine(line: AnalyticsCartLine, quantity: number): GaItem {
  const { merchandise } = line;
  const price = linePrice(line);
  return {
    ...(merchandise.product.vendor ? { item_brand: merchandise.product.vendor } : {}),
    ...(merchandise.product.productType ? { item_category: merchandise.product.productType } : {}),
    item_id: toItemId(merchandise.id),
    item_name: merchandise.product.title,
    item_variant: merchandise.title,
    price: parseAmount(price?.amount ?? ""),
    quantity,
  };
}

export function gaItemFromProduct(product: ProductPayload): GaItem {
  return {
    ...(product.vendor ? { item_brand: product.vendor } : {}),
    ...(product.productType ? { item_category: product.productType } : {}),
    item_id: toItemId(product.variantId),
    item_name: product.title,
    item_variant: product.variantTitle,
    price: parseAmount(product.price.amount),
    quantity: product.quantity,
  };
}

export function gaListParams(payload: CollectionViewPayload): GaListParams {
  const { handle, id } = payload.collection;
  return { item_list_id: toItemId(id), item_list_name: handle };
}

export function gaProductAddedParams(payload: CartLineUpdatePayload): GaCartParams {
  const line = payload.currentLine ?? payload.prevLine;
  if (!line) return { items: [], value: 0 };
  const quantity = payload.currentLine
    ? Math.max(1, payload.currentLine.quantity - (payload.prevLine?.quantity ?? 0))
    : 0;
  const item = gaItemFromCartLine(line, quantity);
  const currency = linePrice(line)?.currencyCode;
  return {
    ...(currency ? { currency } : {}),
    items: [item],
    value: roundMoney(item.price * item.quantity),
  };
}

export function gaProductRemovedParams(payload: CartLineUpdatePayload): GaCartParams {
  const line = payload.prevLine ?? payload.currentLine;
  if (!line) return { items: [], value: 0 };
  const quantity = payload.prevLine
    ? Math.max(1, payload.prevLine.quantity - (payload.currentLine?.quantity ?? 0))
    : 0;
  const item = gaItemFromCartLine(line, quantity);
  const currency = linePrice(line)?.currencyCode;
  return {
    ...(currency ? { currency } : {}),
    items: [item],
    value: roundMoney(item.price * item.quantity),
  };
}

export function gaSearchParams(payload: SearchViewPayload): GaSearchParams {
  return { search_term: redactSearchTerm(payload.searchTerm) };
}

export function gaViewItemParams(payload: ProductViewPayload): GaCartParams {
  const items = payload.products.map(gaItemFromProduct);
  const first = payload.products[0];
  return {
    ...(first?.price.currencyCode ? { currency: first.price.currencyCode } : {}),
    items,
    value: roundMoney(items.reduce((sum, item) => sum + item.price * item.quantity, 0)),
  };
}

export function isAnalyticsCart(cart: Record<string, unknown>): cart is AnalyticsCart {
  return Boolean(cart.id && cart.updatedAt && cart.lines);
}
