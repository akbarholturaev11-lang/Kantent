/** Shared brand artwork is not a genuine app screenshot. Legacy, unscoped
 * paths stay readable to preserve historical source bindings. New scoped
 * captures must match the selected video locale. Browser-safe pure helper.
 */
const LOCALES = {"ru": "ru-RU", "tg": "tg-TJ", "uz": "uz-UZ"};
export function scopedUiCaptureError(value, locale) {
  if (typeof value !== "string") return null;
  const relative = value.replace(/^public\//u, "");
  if (!relative.startsWith("promo-captures/")) return null;
  if (relative.split("/").some(part => !part || part === "." || part === "..") ||
      /[\\%?#\u0000-\u001f]/u.test(relative))
    return "Invalid genuine capture path";
  const scope = relative.split("/")[1];
  if (scope === "shared") return "Shared brand artwork is not a genuine capture";
  if (Object.hasOwn(LOCALES, scope) && LOCALES[scope] !== locale)
    return `UI capture language mismatch: ${scope} requires ${LOCALES[scope]}, video is ${locale ?? "unknown"}`;
  return null;
}
