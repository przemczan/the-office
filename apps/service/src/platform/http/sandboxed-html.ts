/**
 * The policy an uploaded HTML file is served with. Its address sits on The Office's own origin, so
 * its scripts run in an isolated origin and nothing from outside the file loads into it, opened in
 * a tab as in the preview's frame. It can still navigate away, which no policy stops; the page it
 * leaves for can't reach The Office either. Only The Office's own pages may frame it, as the
 * preview does.
 */
export const SANDBOXED_HTML_CONTENT_SECURITY_POLICY =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";
