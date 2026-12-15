/**
 * Only same-site paths are allowed as a post-login destination, so a crafted link
 * (https://evil.example, //evil.example, javascript:...) can never bounce a user off-site.
 */
export function safeRedirect(target: unknown, fallback = "/"): string {
  if (typeof target !== "string") return fallback;
  if (!target.startsWith("/") || target.startsWith("//") || target.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(target)) return fallback;
  const path = target.split(/[?#]/)[0];
  if (path === "/login" || path === "/register") return fallback; // never loop back to the auth pages
  return target;
}
