/**
 * Where to send someone after login/signup. Only paths inside this site are
 * allowed ("/academy", "/level/O_LEVEL/year"…): anything else — another
 * site, "//evil.com", "/\\evil.com" — falls back to the default, so a link
 * can never use our login page to bounce a student to a fake site.
 */
export function safeNext(raw: string | string[] | undefined | null, fallback = "/level"): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback;
  return value;
}
