import { validateHeaderName, validateHeaderValue } from "node:http";
import { SENT_BYTES } from "../../domain/internet-limits.js";
import { ToolCallRefused, type ToolRequest } from "../../domain/tool-call.js";

/** One request as it is sent: the tool's own, or the one a redirect asks for. */
export interface OutgoingRequest {
  readonly address: URL;
  readonly method: string;
  /** Lower-cased names, without the ones The Office sets. */
  readonly headers: readonly (readonly [string, string])[];
  readonly body: Uint8Array | null;
}

const METHOD = /^[!#$%&'*+.^_`|~0-9A-Z-]+$/;
const REFUSED_METHODS = new Set(["CONNECT", "TRACE"]);
const METHODS_WITH_BODY = new Set(["POST", "PUT", "PATCH"]);

/** The connection's own headers, and those The Office sets by the address and the body it sends. */
const DROPPED_HEADERS = new Set([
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
const SIGN_IN_HEADERS = new Set(["authorization", "cookie"]);

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** The request a tool asks for, checked, without the headers it can't set. */
export function outgoingRequest(request: ToolRequest): OutgoingRequest {
  return {
    address: checkedAddress(request.address),
    method: checkedMethod(request.method),
    headers: checkedHeaders(request.headers),
    body: checkedBody(request),
  };
}

/** The request the answer redirects to; undefined when it is no redirect. */
export function redirectedRequest(
  request: OutgoingRequest,
  status: number,
  location: string | undefined,
): OutgoingRequest | undefined {
  if (!REDIRECT_STATUSES.has(status) || location === undefined) return undefined;
  const address = redirectAddress(request.address, location);
  const becomesGet =
    (status === 303 && request.method !== "HEAD") ||
    ((status === 301 || status === 302) && request.method === "POST");
  const isOtherSite = address.origin !== request.address.origin;
  return {
    address,
    method: becomesGet ? "GET" : request.method,
    headers: request.headers.filter(
      ([name]) =>
        !(isOtherSite && SIGN_IN_HEADERS.has(name)) && !(becomesGet && name.startsWith("content-")),
    ),
    body: becomesGet ? null : request.body,
  };
}

/** All the headers to send but `Host`, which Node sets by the address. */
export function headersToSend({
  method,
  headers,
  body,
}: OutgoingRequest): Record<string, string | string[]> {
  const sent = new Map<string, string[]>([["user-agent", ["Mozilla/5.0 (compatible; ShelfTool)"]]]);
  const setByTool = new Set<string>();
  for (const [name, value] of headers) {
    sent.set(name, setByTool.has(name) ? [...(sent.get(name) ?? []), value] : [value]);
    setByTool.add(name);
  }
  sent.set("accept-encoding", ["gzip, deflate, br"]);
  if (body !== null || METHODS_WITH_BODY.has(method)) {
    sent.set("content-length", [String(body?.byteLength ?? 0)]);
  }
  return Object.fromEntries(
    [...sent].map(([name, values]) => [name, values.length === 1 ? (values[0] ?? "") : values]),
  );
}

function checkedAddress(text: string): URL {
  const address = URL.canParse(text) ? new URL(text) : undefined;
  if (address === undefined || !isWebAddress(address)) {
    throw new ToolCallRefused(
      "wrong-call",
      "A request needs a whole http or https address, such as https://example.com/data.",
    );
  }
  if (hasSignIn(address)) {
    throw new ToolCallRefused(
      "wrong-call",
      "An address can't hold a user name or a password. Send them in an Authorization header.",
    );
  }
  address.hash = "";
  return address;
}

function redirectAddress(from: URL, location: string): URL {
  const address = URL.canParse(location, from.href) ? new URL(location, from) : undefined;
  if (address === undefined || !isWebAddress(address) || hasSignIn(address)) {
    throw new ToolCallRefused(
      "no-answer",
      `${from.hostname} sent the request on to an address that can't be used.`,
    );
  }
  address.hash = "";
  return address;
}

function isWebAddress({ protocol }: URL): boolean {
  return protocol === "http:" || protocol === "https:";
}

function hasSignIn({ username, password }: URL): boolean {
  return username !== "" || password !== "";
}

function checkedMethod(text: string): string {
  const method = text.toUpperCase();
  if (!METHOD.test(method) || REFUSED_METHODS.has(method)) {
    throw new ToolCallRefused("wrong-call", "A request can't use this method.");
  }
  return method;
}

function checkedHeaders(headers: ToolRequest["headers"]): readonly (readonly [string, string])[] {
  return headers
    .map(([name, value]): readonly [string, string] => {
      if (!isValidHeader(name, value)) {
        throw new ToolCallRefused(
          "wrong-call",
          "One of the request's headers has a name or a value that can't be sent.",
        );
      }
      return [name.toLowerCase(), value];
    })
    .filter(([name]) => !DROPPED_HEADERS.has(name) && !name.startsWith("proxy-"));
}

function isValidHeader(name: string, value: string): boolean {
  try {
    validateHeaderName(name);
    validateHeaderValue(name, value);
    return true;
  } catch {
    return false;
  }
}

function checkedBody({ address, headers, body }: ToolRequest): Uint8Array | null {
  const headerCharacters = headers.reduce(
    (sum, [name, value]) => sum + name.length + value.length,
    0,
  );
  if (address.length + headerCharacters + (body?.byteLength ?? 0) > SENT_BYTES) {
    throw new ToolCallRefused("limit", "A request can send at most 5 MB.");
  }
  return body;
}
