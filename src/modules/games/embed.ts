/**
 * Embed allow-list handling. A game with an empty list may be embedded
 * anywhere (no CSP header emitted); a non-empty list becomes a
 * `frame-ancestors` directive on /play responses, enforced by the proxy.
 */

export const MAX_EMBED_ORIGINS = 20;

export type ParsedOrigins =
  | { ok: true; origins: string[] }
  | { ok: false; error: string };

/**
 * Parse a creator-entered origin list (one per line, commas tolerated).
 * Each entry must be a bare origin — scheme + host + optional port,
 * no path/query/credentials. Normalized (lowercase, default ports dropped
 * by the URL parser) and deduplicated, order preserved.
 */
export function parseAllowedOrigins(text: string): ParsedOrigins {
  const entries = text
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  const origins: string[] = [];
  for (const entry of entries) {
    let url: URL;
    try {
      url = new URL(entry);
    } catch {
      return {
        ok: false,
        error: `"${entry}" is not a valid origin — use e.g. https://school.example.com`,
      };
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return { ok: false, error: `"${entry}" must use http:// or https://` };
    }
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    ) {
      return {
        ok: false,
        error: `"${entry}" must be a bare origin without a path — e.g. https://school.example.com`,
      };
    }
    if (!origins.includes(url.origin)) {
      origins.push(url.origin);
    }
  }
  if (origins.length > MAX_EMBED_ORIGINS) {
    return {
      ok: false,
      error: `At most ${MAX_EMBED_ORIGINS} embed origins are supported`,
    };
  }
  return { ok: true, origins };
}

/**
 * CSP value for a game's allow-list, or null when unrestricted.
 * 'self' is always included so the creator's own pages can embed.
 */
export function frameAncestorsValue(origins: string[]): string | null {
  if (origins.length === 0) {
    return null;
  }
  return `frame-ancestors 'self' ${origins.join(" ")}`;
}
