/**
 * Lets a page connect to its own origin alone, in a browser that knows the header (spec §2.19.1,
 * "The ways round it"): it closes what no Content-Security-Policy covers, peer connections and links
 * that connect ahead.
 */
export const OWN_ORIGIN_CONNECTIONS_ONLY = { "Connection-Allowlist": "(response-origin)" } as const;

/**
 * The policy an uploaded HTML file is served with. Its address sits on The Office's own origin, so
 * its scripts run in an isolated origin and nothing from outside the file loads into it, opened in
 * a tab as in the preview's frame. It can still navigate away, which no policy stops; the page it
 * leaves for can't reach The Office either. Only The Office's own pages may frame it, as the
 * preview does.
 */
export const SANDBOXED_HTML_CONTENT_SECURITY_POLICY =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";

/** What every answer with an uploaded HTML file says: an Agent or a tool may have written it. */
export const SANDBOXED_HTML_HEADERS = {
  "Content-Security-Policy": SANDBOXED_HTML_CONTENT_SECURITY_POLICY,
  ...OWN_ORIGIN_CONNECTIONS_ONLY,
} as const;
