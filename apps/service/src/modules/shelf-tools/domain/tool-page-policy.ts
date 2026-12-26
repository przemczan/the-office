/**
 * What every answer below a page pass's address says to the browser (spec §2.19, "How it is
 * served"): the page has an origin of its own that equals no other, loads its own files alone and
 * sends nothing anywhere. `passAddress` is the pass's whole address, ending in "/". The page of a
 * tool `held` to its named sites runs its script files alone, as each of those is served without
 * peer connections (spec §2.19.1, "The ways round it").
 */
export function toolPageHeaders(
  passAddress: string,
  held: boolean,
): Readonly<Record<string, string>> {
  return {
    "Content-Security-Policy": [
      "sandbox allow-scripts allow-forms allow-downloads",
      "default-src 'none'",
      `script-src ${passAddress}${held ? "" : " 'unsafe-inline'"}`,
      `style-src ${passAddress} 'unsafe-inline'`,
      `img-src ${passAddress} data: blob:`,
      `font-src ${passAddress} data:`,
      `media-src ${passAddress} data: blob:`,
      "connect-src 'none'",
      "form-action 'none'",
      "base-uri 'none'",
      "frame-ancestors 'self'",
    ].join("; "),
    // Closes what the policy knows nothing of, peer connections and links that connect ahead, where
    // the browser knows it.
    "Connection-Allowlist": "(response-origin)",
    // The page's origin is no site's, so its module scripts are cross-origin even to itself.
    "Access-Control-Allow-Origin": "*",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
}
