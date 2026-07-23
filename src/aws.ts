/** AWS Marketplace listing extraction.
 *
 * There is NO keyless search API (the Discovery API is auth-gated and the
 * search/seller pages are client-rendered). What IS keyless: product pages
 * (/marketplace/pp/prodview-*) render title, seller, description, and the
 * hourly/annual price table server-side. So this module does honest
 * page-extraction for a KNOWN listing id — good for tracking specific
 * listings and hydrating comparisons, not for discovery. */
import { cached } from "./cache.js";

export interface AwsListing {
  prodview: string;
  url: string;
  title?: string;
  seller?: string;
  description?: string;
  /** Distinct dollar amounts found in the server-rendered pricing table,
   * ascending. Interpretation (hourly vs annual vs support) needs the page —
   * these are extraction candidates, flagged as such. */
  price_points_usd: number[];
  extraction_note: string;
}

export function extractListing(html: string, prodview: string): AwsListing {
  const pick = (re: RegExp): string | undefined => {
    const m = html.match(re);
    return m ? decodeEntities(m[1].trim()) : undefined;
  };
  const title =
    pick(/<title[^>]*>\s*(?:AWS Marketplace:\s*)?([^<]+?)\s*<\/title>/i) ??
    pick(/property="og:title"[^>]*content="([^"]+)"/i);
  const description =
    pick(/name="description"[^>]*content="([^"]+)"/i) ??
    pick(/property="og:description"[^>]*content="([^"]+)"/i);
  const seller =
    pick(/"creatorName"\s*:\s*"([^"]{2,80})"/) ??
    pick(/seller-profile[^>]{0,80}>(?:\s*<[^>]+>)*\s*([^<]{2,60})</i);
  const prices = [
    ...new Set(
      [...html.matchAll(/\$(\d{1,6}(?:,\d{3})*\.\d{2})/g)].map((m) =>
        Number(m[1].replace(/,/g, "")),
      ),
    ),
  ].sort((a, b) => a - b);
  return {
    prodview,
    url: `https://aws.amazon.com/marketplace/pp/${prodview}`,
    title,
    seller,
    description,
    price_points_usd: prices,
    extraction_note:
      "server-rendered page extraction: price points are candidates from the pricing table (hourly/annual/support mixed); no keyless AWS search API exists — pass known prodview ids",
  };
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"');
}

export async function awsListing(idOrUrl: string): Promise<AwsListing> {
  const m = idOrUrl.match(/prodview-[a-z0-9]+/i);
  if (!m) throw new Error("pass a prodview id or an aws.amazon.com/marketplace/pp/prodview-... URL");
  const prodview = m[0];
  const html = await cached(`aws:${prodview}`, async () => {
    const res = await fetch(`https://aws.amazon.com/marketplace/pp/${prodview}`, {
      headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" },
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`aws marketplace page HTTP ${res.status}`);
    return res.text();
  });
  return extractListing(html, prodview);
}
