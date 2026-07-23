/** End-to-end MCP protocol test with the real SDK client over stdio. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"] });
const client = new Client({ name: "e2e-test", version: "0.0.0" });
await client.connect(transport);

let failures = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!ok) failures++;
};

const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
check(
  "tools/list returns the 4 tools",
  JSON.stringify(names) === JSON.stringify(["aws_listing", "azure_offer", "azure_search", "compare"]),
  names.join(","),
);

const res = await client.callTool({
  name: "compare",
  arguments: { app: "keycloak", aws_prodviews: ["prodview-yo4upnevznpnk"] },
});
const payload = JSON.parse(res.content[0].text);
const azureRows = payload.rows.filter((r) => r.catalog === "azure").length;
const awsRows = payload.rows.filter((r) => r.catalog === "aws").length;
check("compare returns azure + aws rows", azureRows > 0 && awsRows === 1, `azure=${azureRows} aws=${awsRows}`);
check(
  "compare reports skipped catalogs honestly",
  !!payload.catalogs_skipped?.gcp && !!payload.catalogs_skipped?.oci,
  Object.keys(payload.catalogs_skipped ?? {}).join(","),
);

await client.close();
console.log(failures === 0 ? "\nE2E: ALL PASS" : `\nE2E: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
