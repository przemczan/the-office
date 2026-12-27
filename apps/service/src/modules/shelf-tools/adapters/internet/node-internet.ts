import { lookup as systemLookup } from "node:dns/promises";
import { request as httpRequest, type ClientRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { Injectable } from "@nestjs/common";
import {
  isSameAddress,
  placeOf,
  strictestPlace,
  type AddressPlace,
  type WorkstationNetworks,
} from "../../domain/address-rules.js";
import {
  isAllowedSite,
  isIpAddress,
  isWrittenAsHome,
  siteOf,
  type AllowedSites,
} from "../../domain/named-sites.js";
import { REDIRECTS, REQUEST_MS } from "../../domain/internet-limits.js";
import { secretMask, type SecretMask } from "../../domain/secret-mask.js";
import { isForDevice, isSecretFor, type RequestSecret } from "../../domain/tool-secret.js";
import {
  SiteNotNamed,
  ToolCallRefused,
  type ToolRequest,
  type ToolRequestAnswer,
} from "../../domain/tool-call.js";
import { Internet, type RequestRules } from "../../ports/internet.js";
import { readAnswerBody } from "./answer-body.js";
import {
  headersToSend,
  outgoingRequest,
  redirectedRequest,
  type OutgoingRequest,
} from "./outgoing-request.js";
import { readWorkstationNetworks } from "./workstation-networks.js";

export interface NodeInternetOptions {
  /** The public address's hostname, which no tool may reach; undefined when The Office has none. */
  readonly publicHostname: string | undefined;
  /** Every address of a name, by the workstation's own lookup when left out. */
  readonly lookup?: (hostname: string) => Promise<readonly string[]>;
  /** The workstation's networks as they are now, asked for before each request and redirect. */
  readonly readNetworks?: () => Promise<WorkstationNetworks>;
  /** Where an address is, by the domain's rules when left out. */
  readonly judge?: (address: string, networks: WorkstationNetworks) => AddressPlace;
  /** The whole time a request has, `REQUEST_MS` when left out. */
  readonly requestMilliseconds?: number;
}

/** Answers of these many bytes of headers are read; some sites pass Node's own 16 KB. */
const MOST_HEADER_BYTES = 64 * 1024;

const CERTIFICATE_PROBLEM = /CERT|^UNABLE_TO_|^ERR_TLS/;

/**
 * Sends a tool's requests with Node's own client, each on a connection of its own: no shared agent,
 * no proxy of The Office's environment, no cookies. A name is looked up once, and the connection
 * made only to the addresses checked. It logs nothing, as the address may hold a secret.
 */
@Injectable()
export class NodeInternet extends Internet {
  readonly #publicHostname: string | undefined;
  readonly #lookup: (hostname: string) => Promise<readonly string[]>;
  readonly #readNetworks: () => Promise<WorkstationNetworks>;
  readonly #judge: (address: string, networks: WorkstationNetworks) => AddressPlace;
  readonly #requestMilliseconds: number;

  constructor(options: NodeInternetOptions) {
    super();
    this.#publicHostname =
      options.publicHostname === undefined ? undefined : plainHostname(options.publicHostname);
    this.#lookup = options.lookup ?? lookUpEveryAddress;
    this.#readNetworks = options.readNetworks ?? (() => readWorkstationNetworks());
    this.#judge = options.judge ?? placeOf;
    this.#requestMilliseconds = options.requestMilliseconds ?? REQUEST_MS;
  }

  async send(request: ToolRequest, rules: RequestRules): Promise<ToolRequestAnswer> {
    const first = outgoingRequest(request);
    if (rules.secret && !isSecretFor(rules.secret, first.address)) {
      throw secretNotForSite(rules.secret);
    }
    // The sites asked, each of which may repeat a secret of its own.
    const asked: URL[] = [];
    const mask = (): SecretMask =>
      secretMask([
        ...(rules.secret ? [rules.secret] : []),
        ...(rules.secretsSet ?? []).filter(
          (secret) =>
            secret.name !== rules.secret?.name &&
            asked.some((address) => isSecretFor(secret, address)),
        ),
      ]);
    const time = new AbortController();
    const timer = setTimeout(() => time.abort(), this.#requestMilliseconds);
    try {
      return maskedAnswer(await this.#follow(first, rules, asked, time.signal), mask());
    } catch (error) {
      if (time.signal.aborted) {
        const seconds = this.#requestMilliseconds / 1000;
        throw new ToolCallRefused("limit", `The request took longer than ${seconds} seconds.`);
      }
      throw maskedRefusal(error, mask());
    } finally {
      clearTimeout(timer);
    }
  }

  async #follow(
    first: OutgoingRequest,
    rules: RequestRules,
    asked: URL[],
    signal: AbortSignal,
  ): Promise<ToolRequestAnswer> {
    let request = first;
    let { secret } = rules;
    for (let redirects = 0; redirects <= REDIRECTS; redirects += 1) {
      const checked = await this.#checkedAddresses(request.address, rules, signal);
      const isForHome = secret !== undefined && isForDevice(secret);
      if (secret && isForHome && checked.atHome.length === 0) throw secretNotForSite(secret);
      const addresses = isForHome ? checked.atHome : checked.addresses;
      if (secret && redirects === 0) rules.onSecretSent?.();
      asked.push(request.address);
      const answer = await answerOf(request, secret, addresses, rules.receivedBytes, signal);
      if (!("redirectTo" in answer)) return answer;
      request = answer.redirectTo;
      // Once elsewhere it stays away: where a redirect from there leads is that site's choice.
      if (secret && !isSecretFor(secret, request.address)) secret = undefined;
    }
    throw new ToolCallRefused(
      "no-answer",
      `${first.address.hostname} sent the request on more than ${REDIRECTS} times.`,
    );
  }

  /**
   * The addresses the request may connect to, and those of them at home; throws when one of the name's
   * isn't allowed. A site not named is refused before it is looked up, as a lookup alone tells its owner
   * something, and one let through as a device connects at home alone, whatever else its name has.
   */
  async #checkedAddresses(
    address: URL,
    rules: RequestRules,
    signal: AbortSignal,
  ): Promise<{ readonly addresses: readonly string[]; readonly atHome: readonly string[] }> {
    const { hostname } = address;
    const name = plainHostname(hostname);
    if (name === this.#publicHostname || name === "localhost" || name.endsWith(".localhost")) {
      throw addressRefused();
    }
    const isNamed = isAllowedSite(rules.sites, address);
    const mayBeHome = isIpAddress(hostname) || (rules.homeNetwork && isWrittenAsHome(address));
    if (!isNamed && !mayBeHome) throw siteNotNamed(address, rules.sites);
    const [addresses, networks] = await Promise.all([
      isIP(name) === 0 ? this.#addressesOf(hostname, signal) : [name],
      this.#networks(signal),
    ]);
    const places = this.#placesOf(addresses, networks);
    const place = strictestPlace(places);
    if (place === "refused") throw addressRefused();
    if (place === "home-network" && !rules.homeNetwork) {
      throw new ToolCallRefused("not-allowed", "This tool may not reach your home network.");
    }
    if (!isNamed && place !== "home-network") throw siteNotNamed(address, rules.sites);
    const atHome = addresses.filter((_address, index) => places[index] === "home-network");
    return { addresses: isNamed ? addresses : atHome, atHome };
  }

  async #addressesOf(hostname: string, signal: AbortSignal): Promise<readonly string[]> {
    const addresses = await beforeAbort(this.#lookup(hostname), signal).catch(() => []);
    if (addresses.length === 0) throw noAnswerFrom(hostname);
    return addresses;
  }

  async #networks(signal: AbortSignal): Promise<WorkstationNetworks> {
    try {
      return await beforeAbort(this.#readNetworks(), signal);
    } catch {
      throw networksUnread();
    }
  }

  #placesOf(addresses: readonly string[], networks: WorkstationNetworks): readonly AddressPlace[] {
    try {
      return addresses.map((address) => this.#judge(address, networks));
    } catch {
      throw networksUnread();
    }
  }
}

/** Sends one request to one of the addresses, and reads its answer or where it redirects to. */
async function answerOf(
  request: OutgoingRequest,
  secret: RequestSecret | undefined,
  addresses: readonly string[],
  receivedBytes: number,
  signal: AbortSignal,
): Promise<ToolRequestAnswer | { readonly redirectTo: OutgoingRequest }> {
  const sent = openRequest(request, secret, addresses, signal);
  try {
    const answer = await headOf(sent, request.body);
    const status = answer.statusCode ?? 0;
    const redirectTo = redirectedRequest(request, status, answer.headers.location);
    if (redirectTo !== undefined) return { redirectTo };
    const { bytes, wasDecompressed } = await readAnswerBody(answer, receivedBytes, signal);
    return {
      status,
      headers: answeredHeaders(answer, wasDecompressed),
      body: bytes,
      address: request.address.href,
    };
  } catch (error) {
    throw error instanceof ToolCallRefused ? error : noAnswerFrom(request.address.hostname, error);
  } finally {
    sent.destroy();
  }
}

function openRequest(
  request: OutgoingRequest,
  secret: RequestSecret | undefined,
  addresses: readonly string[],
  signal: AbortSignal,
): ClientRequest {
  const { address, method } = request;
  const hostname = plainHostname(address.hostname);
  const options = {
    agent: false,
    hostname,
    port: address.port,
    path: `${address.pathname}${address.search}`,
    method,
    headers: headersToSend(request, secret),
    lookup: answeringOnly(addresses),
    maxHeaderSize: MOST_HEADER_BYTES,
    signal,
  };
  const sent =
    address.protocol === "https:"
      ? // Whatever The Office's own environment says of certificates.
        httpsRequest({ ...options, rejectUnauthorized: true })
      : httpRequest(options);
  sent.on("socket", (socket) => {
    socket.on("connect", () => {
      const connectedTo = socket.remoteAddress ?? "";
      if (!addresses.some((checked) => isSameAddress(checked, connectedTo))) {
        sent.destroy(addressRefused());
      }
    });
  });
  return sent;
}

/** The answer's status and headers, its body still to be read. */
function headOf(sent: ClientRequest, body: Uint8Array | null): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    sent.on("response", (answer) => {
      // The connection may break at any time from here on, also when nobody reads the body.
      answer.on("error", () => undefined);
      resolve(answer);
    });
    sent.on("upgrade", (_answer, socket) => {
      socket.destroy();
      reject(new Error("The server changed to another protocol."));
    });
    sent.on("error", reject);
    sent.end(body ?? undefined);
  });
}

/** Answers Node's lookup of the name with the addresses checked, so it is never looked up again. */
function answeringOnly(addresses: readonly string[]): LookupFunction {
  const found = addresses.map((address) => ({ address, family: isIP(address) }));
  return (_hostname, options, callback) => {
    const [first] = found;
    if (options.all === true) callback(null, found);
    else callback(null, first?.address ?? "", first?.family);
  };
}

function answeredHeaders(
  { rawHeaders }: IncomingMessage,
  wasDecompressed: boolean,
): ToolRequestAnswer["headers"] {
  const names = rawHeaders.filter((_text, index) => index % 2 === 0);
  return names
    .map((name, index) => [name.toLowerCase(), rawHeaders[index * 2 + 1] ?? ""] as const)
    .filter(
      ([name]) => !(wasDecompressed && (name === "content-encoding" || name === "content-length")),
    );
}

async function lookUpEveryAddress(hostname: string): Promise<readonly string[]> {
  const found = await systemLookup(hostname, { all: true });
  return found.map(({ address }) => address);
}

/** The hostname without the dot that may end it, nor the brackets of an IPv6 address. */
function plainHostname(hostname: string): string {
  return hostname
    .toLowerCase()
    .replace(/\.+$/, "")
    .replace(/^\[(.*)\]$/, "$1");
}

/** The work's outcome, or a rejection as soon as the time is over, for work that can't be stopped. */
function beforeAbort<Value>(work: Promise<Value>, signal: AbortSignal): Promise<Value> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new Error("The time is over."));
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

function maskedAnswer(answer: ToolRequestAnswer, mask: SecretMask): ToolRequestAnswer {
  const body = mask.bytes(answer.body);
  return {
    ...answer,
    headers: answer.headers
      .filter(([name]) => body === answer.body || name !== "content-length")
      // A name can't hold what the mask shows, so a header with a secret in its name is left out.
      .filter(([name]) => mask.text(name) === name)
      .map(([name, value]) => [name, mask.header(value)]),
    body,
    address: mask.text(answer.address),
  };
}

/** A site may redirect to an address with the secret in its name, which a refusal would repeat. */
function maskedRefusal(error: unknown, mask: SecretMask): unknown {
  if (error instanceof SiteNotNamed) {
    return new SiteNotNamed(mask.text(error.site), mask.text(error.message));
  }
  return error instanceof ToolCallRefused
    ? new ToolCallRefused(error.code, mask.text(error.message))
    : error;
}

function secretNotForSite({ name, site }: RequestSecret): ToolCallRefused {
  return new ToolCallRefused(
    "secret-not-for-site",
    `The secret ${name} is for ${site} alone, so the request wasn't sent.`,
  );
}

function siteNotNamed(address: URL, named: AllowedSites): SiteNotNamed {
  const site = siteOf(address);
  return named?.includes(site)
    ? new SiteNotNamed(site, `This tool reaches ${site} by https alone.`)
    : new SiteNotNamed(site);
}

function addressRefused(): ToolCallRefused {
  return new ToolCallRefused(
    "address-refused",
    "A tool can't reach The Office or its workstation.",
  );
}

/** With the workstation's own addresses unknown, no address can be told apart from them. */
function networksUnread(): ToolCallRefused {
  return new ToolCallRefused(
    "address-refused",
    "The Office couldn't read its workstation's own addresses, so it refused the request.",
  );
}

/** In words for the user alone: what went wrong underneath could tell the tool of the network. */
function noAnswerFrom(hostname: string, error?: unknown): ToolCallRefused {
  const code = (error as NodeJS.ErrnoException | undefined)?.code ?? "";
  return new ToolCallRefused(
    "no-answer",
    CERTIFICATE_PROBLEM.test(code)
      ? `${hostname} has no certificate The Office can trust.`
      : `${hostname} didn't answer.`,
  );
}
