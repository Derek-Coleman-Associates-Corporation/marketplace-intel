#!/usr/bin/env node
/** marketplace-intel — MCP server for cloud-marketplace search & comparison.
 * Keyless, zero telemetry. Honest about per-catalog capability:
 *   Azure  — full catalog search + offer detail (public catalog API)
 *   AWS    — listing extraction by prodview id (pages are server-rendered;
 *            search/discovery is auth-gated, so no keyless AWS search)
 *   GCP    — partner-gated API, roadmap
 *   OCI    — legacy public API retired 2026, new site is an opaque SPA, roadmap
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { azureSearch, azureOffer } from "./azure.js";
import { awsListing } from "./aws.js";

const server = new McpServer({ name: "marketplace-intel", version: "0.1.0" });

const CATALOG_NOTES = {
  aws_search: "no keyless AWS search API (Discovery API is auth-gated; search pages are client-rendered) — pass known prodview ids to aws_listing / compare",
  gcp: "Google Cloud Marketplace catalog API is partner-gated — roadmap",
  oci: "Oracle retired the public cloudmarketplace API; marketplace.oracle.com is an opaque SPA — roadmap",
};

function jsonResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 1) }] };
}

server.tool(
  "azure_search",
  "Search the Azure Marketplace public catalog by name (substring or prefix), publisher id, and/or offer type. Returns offers with publisher, type, ids, summary.",
  {
    query: z.string().optional().describe("Name text, e.g. keycloak"),
    match: z.enum(["contains", "prefix"]).default("contains"),
    publisherId: z.string().optional().describe("Exact publisherId filter"),
    offerType: z.string().optional().describe("e.g. VirtualMachine, SaaS, AzureApplication"),
    top: z.number().int().min(1).max(100).default(20),
  },
  async (args) => jsonResult({ results: await azureSearch(args), source: "catalogapi.azure.com" }),
);

server.tool(
  "azure_offer",
  "Fetch one Azure Marketplace offer by bigId (from azure_search) with plans and any exposed pricing.",
  { bigId: z.string().describe("Offer bigId, e.g. DZH318XZM4WZ") },
  async ({ bigId }) => {
    const detail = await azureOffer(bigId.trim());
    return jsonResult(detail ?? { found: false, bigId });
  },
);

server.tool(
  "aws_listing",
  "Extract title, seller, description, and price points from an AWS Marketplace listing page (prodview id or URL). Honest page-extraction — see extraction_note in the result.",
  { listing: z.string().describe("prodview-xxxxx id or full listing URL") },
  async ({ listing }) => jsonResult(await awsListing(listing)),
);

server.tool(
  "compare",
  "Cross-marketplace comparison for an app: full Azure catalog search + AWS rows for any prodview ids you supply. Reports which catalogs were searched and which were skipped and why — no silent gaps.",
  {
    app: z.string().describe("App name to compare, e.g. keycloak"),
    aws_prodviews: z.array(z.string()).default([]).describe("Known AWS prodview ids to include as AWS rows"),
    top_azure: z.number().int().min(1).max(50).default(15),
  },
  async ({ app, aws_prodviews, top_azure }) => {
    const [azure, aws] = await Promise.all([
      azureSearch({ query: app, match: "contains", top: top_azure }),
      Promise.all(
        aws_prodviews.map((p) =>
          awsListing(p).catch((e) => ({ prodview: p, error: String(e?.message ?? e) })),
        ),
      ),
    ]);
    return jsonResult({
      app,
      rows: [
        ...azure.map((o) => ({
          catalog: "azure",
          name: o.displayName,
          publisher: o.publisherDisplayName ?? o.publisherId,
          offer_type: o.offerType,
          pricing_types: o.pricingTypes,
          id: o.bigId,
        })),
        ...aws.map((l: any) => ({
          catalog: "aws",
          name: l.title,
          publisher: l.seller,
          price_points_usd: l.price_points_usd,
          id: l.prodview,
          ...(l.error ? { error: l.error } : {}),
        })),
      ],
      catalogs_searched: ["azure", ...(aws_prodviews.length ? ["aws (supplied ids)"] : [])],
      catalogs_skipped: {
        ...(aws_prodviews.length === 0 ? { aws_search: CATALOG_NOTES.aws_search } : {}),
        gcp: CATALOG_NOTES.gcp,
        oci: CATALOG_NOTES.oci,
      },
    });
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("marketplace-intel MCP server running on stdio");
