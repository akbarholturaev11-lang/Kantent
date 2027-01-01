import test from "node:test";
import assert from "node:assert/strict";
import { socialLinks, verifySocialLink } from "./social-links.mjs";
test("all 24 fixed website aliases and six storefront sources preserve the selected account group", async () => {
  const rows = socialLinks({
    campaign: "serial-20270104",
    content: "expert-serial-001",
  });
  assert.equal(rows.length, 30);
  assert.equal(new Set(rows.map((r) => r.url)).size, 30);
  const row = rows.find(
    (r) =>
      r.business === "professional" &&
      r.language === "tg" &&
      r.platform === "instagram",
  );
  assert.ok(row.url.includes("/insta/tj/pro"));
  const location =
    "https://hskai.app/download?lang=tj&utm_source=instagram&utm_medium=social&utm_term=tj-pro&utm_campaign=serial-20270104&utm_content=expert-serial-001";
  const response = () =>
    new Response(null, { status: 302, headers: { location } });
  assert.equal((await verifySocialLink(row, response)).ok, true);
  for (const value of [
    location.replace("tj-pro", "tj-main"),
    location.replace("instagram", "tiktok"),
    location.replace("hskai.app", "example.com"),
    location + "&utm_source=youtube",
    location.replace("expert-serial-001", "expert-serial-002"),
  ])
    assert.equal(
      (
        await verifySocialLink(
          row,
          () =>
            new Response(null, { status: 302, headers: { location: value } }),
        )
      ).ok,
      false,
    );
  assert.throws(() => socialLinks({ campaign: "https://other.example/" }));
  assert.equal(
    (
      await verifySocialLink(row, () => {
        throw Error("network");
      })
    ).reason,
    "connection-unavailable",
  );
});
