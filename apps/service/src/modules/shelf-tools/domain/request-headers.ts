import { validateHeaderName, validateHeaderValue } from "node:http";

/** The connection's own headers, and those The Office sets by the address and the body it sends. */
const SET_BY_THE_OFFICE = new Set([
  "host",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "te",
  "trailer",
  "upgrade",
  "http2-settings",
  "content-length",
  "expect",
  "accept-encoding",
]);

/** Whether a tool's request can't choose this header, whatever the case of its name. */
export function isSetByTheOffice(name: string): boolean {
  const lowerCased = name.toLowerCase();
  return SET_BY_THE_OFFICE.has(lowerCased) || lowerCased.startsWith("proxy-");
}

export function isValidHeader(name: string, value: string): boolean {
  try {
    validateHeaderName(name);
    validateHeaderValue(name, value);
    return true;
  } catch {
    return false;
  }
}
