/** Live smoke against the real catalogs. Run after `npm run build`. */
import { azureSearch, azureOffer } from "../dist/azure.js";
import { awsListing } from "../dist/aws.js";

let failures = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!ok) failures++;
};

const kc = await azureSearch({ query: "keycloak", match: "contains", top: 10 });
check("azure contains-search finds keycloak offers", kc.length > 0, `${kc.length} offers`);

const ours = await azureSearch({ query: "Nextcloud", match: "contains", top: 50 });
check("azure search returns publisher display names", ours.every((o) => o.displayName), `${ours.length} rows`);

const first = kc.find((o) => o.bigId);
if (first) {
  const detail = await azureOffer(first.bigId);
  check("azure offer detail fetch by bigId", !!detail && detail.offer.displayName === first.displayName,
    `${detail?.offer.displayName} plans=${detail?.plans.length} has_plans=${detail?.raw_has_plans}`);
} else {
  check("azure offer detail fetch by bigId", false, "no bigId in search results");
}

const nginx = await awsListing("prodview-yt76h3kvcrh34");
check("aws listing extraction: title", !!nginx.title && /NGINX/i.test(nginx.title), nginx.title);
check("aws listing extraction: price points present", nginx.price_points_usd.length > 0,
  `[${nginx.price_points_usd.slice(0, 6).join(", ")}]`);

console.log(failures === 0 ? "\nSMOKE: ALL PASS" : `\nSMOKE: ${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
