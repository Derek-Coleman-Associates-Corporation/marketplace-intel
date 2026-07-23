/** Azure Marketplace public catalog API (catalogapi.azure.com, legacy
 * api-version — the current one is X-API-Key-gated; the legacy endpoint is
 * public and still serves the full catalog with OData filters).
 *
 * Verified live 2026-07-22: `contains(displayName,'x')`, `startswith(...)`,
 * and `publisherId eq '...'` all work; `substringof` does not. */
import { cached } from "./cache.js";

const BASE = "https://catalogapi.azure.com/offers";
const APIV = "2018-08-01-beta";

export interface AzureOfferLite {
  displayName: string;
  publisherId?: string;
  publisherDisplayName?: string;
  offerType?: string;
  bigId?: string;
  legacyId?: string;
  summary?: string;
  pricingTypes?: string[];
  categories?: string[];
}

export interface AzurePlanInfo {
  planId?: string;
  displayName?: string;
  pricingTypes?: string[];
  prices: { currency?: string; unit?: string; retailPrice?: number; term?: string }[];
}

function liteOf(item: any): AzureOfferLite {
  return {
    displayName: item.displayName,
    publisherId: item.publisherId,
    publisherDisplayName: item.publisherDisplayName,
    offerType: item.offerType,
    bigId: item.bigId,
    legacyId: item.legacyId ?? item.offerId,
    summary: item.summary,
    pricingTypes: item.pricingTypes,
    categories: item.categoryIds ?? item.categories,
  };
}

async function catalogGet(params: string): Promise<any> {
  const url = `${BASE}?api-version=${APIV}&${params}`;
  return cached(`azure:${params}`, async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(25_000) });
    if (!res.ok) throw new Error(`catalogapi ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  });
}

/** Search by name substring / prefix / publisher. */
export async function azureSearch(opts: {
  query?: string;
  match?: "contains" | "prefix";
  publisherId?: string;
  offerType?: string;
  top?: number;
}): Promise<AzureOfferLite[]> {
  const filters: string[] = [];
  if (opts.query) {
    // contains()/startswith() are CASE-SENSITIVE on this endpoint (verified
    // live: 'keycloak' ≠ 'Keycloak'). Query several case variants in one
    // OR-filter so callers get natural search behavior.
    const fn = opts.match === "prefix" ? "startswith" : "contains";
    const raw = opts.query.trim();
    const variants = [
      ...new Set([
        raw,
        raw.toLowerCase(),
        raw.toUpperCase(),
        raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase(),
      ]),
    ].map((v) => v.replace(/'/g, "''"));
    filters.push(
      "(" + variants.map((v) => `${fn}(displayName,'${v}')`).join(" or ") + ")",
    );
  }
  if (opts.publisherId) filters.push(`publisherId eq '${opts.publisherId.replace(/'/g, "''")}'`);
  if (opts.offerType) filters.push(`offerType eq '${opts.offerType.replace(/'/g, "''")}'`);
  if (filters.length === 0) throw new Error("azure_search needs query and/or publisherId");
  const top = Math.min(opts.top ?? 20, 100);
  const j = await catalogGet(
    `$filter=${encodeURIComponent(filters.join(" and "))}&$top=${top}`,
  );
  return (j.items ?? []).map(liteOf);
}

/** Full offer detail (incl. plans/pricing where the catalog exposes them). */
export async function azureOffer(bigId: string): Promise<{
  offer: AzureOfferLite;
  plans: AzurePlanInfo[];
  raw_has_plans: boolean;
} | null> {
  const q = bigId.replace(/'/g, "''");
  const j = await catalogGet(`$filter=${encodeURIComponent(`bigId eq '${q}'`)}&$top=1`);
  const item = (j.items ?? [])[0];
  if (!item) return null;
  const plans: AzurePlanInfo[] = (item.plans ?? []).map((p: any) => ({
    planId: p.planId ?? p.id,
    displayName: p.displayName,
    pricingTypes: p.pricingTypes,
    prices: (p.availabilities ?? []).flatMap((av: any) =>
      (av.terms ?? []).map((t: any) => ({
        currency: t.price?.currencyCode ?? av.pricing?.currencyCode,
        retailPrice: t.price?.listPrice ?? t.price?.retailPrice,
        unit: t.termUnits ?? t.termUnit,
        term: t.termDescription,
      })),
    ),
  }));
  return { offer: liteOf(item), plans, raw_has_plans: Array.isArray(item.plans) && item.plans.length > 0 };
}
