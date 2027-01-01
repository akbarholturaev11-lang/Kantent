import { pathToFileURL } from "node:url";
import { read, check } from "./base.mjs";
export function socialLinks({ campaign, content } = {}) {
  const config = read(
    "content/publication-destinations.json",
  ).shortSocialAcquisition;
  for (const value of [campaign, content])
    check(
      value === undefined || /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value),
      "simple campaign or content ID required",
    );
  const links = [];
  for (const [platform, slug] of Object.entries(config.platformPaths))
    for (const [language, suffix] of Object.entries(config.languageSuffixes))
      for (const group of config.professionalPlatforms.includes(platform)
        ? ["main", "pro"]
        : ["main"]) {
        const url = new URL(
          config.origin +
            "/" +
            slug +
            suffix +
            (group === "pro" ? config.professionalSuffix : ""),
        );
        if (campaign) url.searchParams.set("utm_campaign", campaign);
        if (content) url.searchParams.set("utm_content", content);
        links.push({
          business: group === "pro" ? "professional" : "hsk-ai",
          language,
          platform,
          url: url.href,
          destination: "https://hskai.app/download",
          declaredSource: platform,
          group,
        });
      }
  for (const platform of Object.keys(config.platformPaths)) {
    const url = new URL("https://shop.hskai.app/");
    url.searchParams.set("utm_source", platform);
    url.searchParams.set("utm_medium", "social");
    url.searchParams.set("utm_campaign", campaign ?? "bio");
    if (content) url.searchParams.set("utm_content", content);
    links.push({
      business: "shop",
      language: null,
      platform,
      url: url.href,
      destination: "https://shop.hskai.app/",
    });
  }
  return links;
}
export async function verifySocialLink(link, request = fetch) {
  const checks = [];
  for (const method of ["HEAD", "GET"]) {
    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await request(link.url, {
          method,
          redirect: "manual",
          signal: AbortSignal.timeout(16000),
        });
        break;
      } catch {
        if (attempt === 1)
          return {
            ...link,
            ok: false,
            reason: "connection-unavailable",
            checks,
          };
      }
    }
    const location = response.headers.get("location");
    let ok = response.status === 200;
    if (link.business !== "shop") {
      const expected = new URL(link.destination);
      expected.searchParams.set(
        "lang",
        link.language === "tg" ? "tj" : link.language,
      );
      expected.searchParams.set("utm_source", link.platform);
      expected.searchParams.set("utm_medium", "social");
      expected.searchParams.set(
        "utm_term",
        (link.language === "tg" ? "tj" : link.language) + "-" + link.group,
      );
      const source = new URL(link.url);
      for (const key of ["utm_campaign", "utm_content"])
        if (source.searchParams.has(key))
          expected.searchParams.set(key, source.searchParams.get(key));
      const target = location ? new URL(location, link.url) : null;
      ok =
        response.status === 302 &&
        target?.origin === expected.origin &&
        target?.pathname === expected.pathname &&
        [...expected.searchParams].length === [...target.searchParams].length &&
        [...expected.searchParams].every(
          ([key, value]) =>
            target.searchParams.getAll(key).length === 1 &&
            target.searchParams.get(key) === value,
        );
    }
    await response.body?.cancel();
    checks.push({ method, status: response.status, location, ok });
  }
  return { ...link, ok: checks.every((c) => c.ok), checks };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const links = socialLinks();
  if (process.argv.includes("--check")) {
    const results = [];
    // Keep a small number of read requests in flight.
    for (let i = 0; i < links.length; i += 4)
      results.push(
        ...(await Promise.all(
          links.slice(i, i + 4).map((row) => verifySocialLink(row)),
        )),
      );
    console.log(
      JSON.stringify(
        { checkedAt: new Date().toISOString(), links: results },
        null,
        2,
      ),
    );
    if (results.some((r) => !r.ok)) process.exitCode = 1;
  } else
    console.log(
      JSON.stringify(
        {
          links,
          meaning:
            "Declared platform and language. A redirect does not establish a view, registration or purchase.",
        },
        null,
        2,
      ),
    );
}
