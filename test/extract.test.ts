import { describe, it, expect } from "vitest";
import { extractListing } from "../src/aws.js";

const HTML = `
<html><head>
<title data-rh="true">AWS Marketplace: NGINX Web Server (Hardened) on Amazon Linux 2023</title>
<meta data-rh="true" name="description" content="NGINX on Amazon Linux 2023, security-hardened for production.">
</head><body>
<script>var x = {"creator":{"creatorName":"Derek Coleman &amp; Associates","creatorId":"seller-x"}};</script>
<td>$0.46</td><td>$1.84</td><td>$0.00</td>
<span>$1,234.56</span>
<td>$0.46</td>
</body></html>`;

describe("extractListing", () => {
  it("pulls title, seller, description, deduped ascending prices", () => {
    const l = extractListing(HTML, "prodview-test123");
    expect(l.title).toBe("NGINX Web Server (Hardened) on Amazon Linux 2023");
    expect(l.seller).toBe("Derek Coleman & Associates");
    expect(l.description).toContain("security-hardened");
    expect(l.price_points_usd).toEqual([0, 0.46, 1.84, 1234.56]);
    expect(l.url).toContain("prodview-test123");
    expect(l.extraction_note).toContain("no keyless AWS search API");
  });
  it("survives a page with nothing extractable", () => {
    const l = extractListing("<html></html>", "prodview-x");
    expect(l.title).toBeUndefined();
    expect(l.price_points_usd).toEqual([]);
  });
});
