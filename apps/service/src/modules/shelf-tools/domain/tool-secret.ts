import { isWrittenAsHome, siteOf } from "./named-sites.js";
import { isSetByTheOffice, isValidHeader } from "./request-headers.js";
import type { UserMention } from "./shelf-tool.js";

/** A secret a version names, which a user types and the tool never sees (spec §2.19.1, "Secrets"). */
export interface DeclaredSecret {
  /**
   * The one site it is for: a named site, by its name, or a device of the home network, by its
   * origin, such as `http://192.168.1.20:8123`.
   */
  readonly site: string;
  /** The header it goes in. */
  readonly header: string;
  /** What comes before it in the header, such as `Bearer `; empty for nothing. */
  readonly before: string;
  readonly why: string;
}

/** The secrets a version names, by their names. */
export type DeclaredSecrets = Readonly<Record<string, DeclaredSecret>>;

/** A secret with its value, as a request takes it. */
export interface RequestSecret extends Omit<DeclaredSecret, "why"> {
  readonly name: string;
  readonly value: string;
}

/** That a secret's value is set, without it. */
export interface SetSecret extends Omit<DeclaredSecret, "why"> {
  readonly name: string;
  readonly setBy: UserMention;
  readonly setAt: Date;
}

export type SecretToKeep = SetSecret & Pick<RequestSecret, "value">;

/** What a change does to the values kept for a tool. */
export interface SecretsChange {
  /** The names whose values are deleted. */
  readonly deleted: readonly string[];
  /** The value kept, in place of one of the same name. */
  readonly kept?: SecretToKeep;
}

/** How many of a run's requests went out with one secret. */
export interface SecretCount extends Pick<RequestSecret, "name" | "site"> {
  readonly requests: number;
}

/** A request of an open tool that went out with a secret. */
export interface SecretUse extends Pick<RequestSecret, "name" | "site"> {
  readonly toolId: string;
  readonly version: number;
  readonly openedBy: UserMention;
  readonly at: Date;
}

/** The uses of one secret in a tool's record, joined while each came within an hour of the last. */
export interface SecretUseEntry extends Omit<SecretUse, "toolId"> {
  readonly id: string;
  readonly firstAt: Date;
  readonly times: number;
}

export const SECRETS = 10;
export const SECRET_VALUE_LENGTH = 4000;
const SECRET_NAME_LENGTH = 60;
const BEFORE_LENGTH = 100;
const FIELDS: readonly string[] = ["site", "header", "before", "why"];

const DEVICE_SITE = /^https?:\/\//;

/** Whether the secret is for a device of the home network, not for a named site. */
export function isForDevice({ site }: Pick<DeclaredSecret, "site">): boolean {
  return DEVICE_SITE.test(site);
}

/** Whether the secret is sent with no encryption, for anybody on that network to read. */
export function isSentInTheOpen({ site }: Pick<DeclaredSecret, "site">): boolean {
  return site.startsWith("http://");
}

/** Whether a request to the address may carry the secret. */
export function isSecretFor(secret: Pick<DeclaredSecret, "site">, address: URL): boolean {
  return isForDevice(secret)
    ? address.origin === secret.site
    : address.protocol === "https:" && siteOf(address) === secret.site;
}

type Use = Omit<DeclaredSecret, "why">;

/** The values a version with these secrets can't use, as they were typed for another name, site or header. */
export function unusableSecrets(
  declared: DeclaredSecrets,
  set: readonly SetSecret[],
): readonly string[] {
  return set
    .filter((secret) => {
      const named = declaredSecret(declared, secret.name);
      return named === undefined || !isSameUse(named, secret);
    })
    .map(({ name }) => name);
}

/** The secret of that name, for a name anybody may have written. */
export function declaredSecret(
  declared: DeclaredSecrets,
  name: string,
): DeclaredSecret | undefined {
  return Object.hasOwn(declared, name) ? declared[name] : undefined;
}

/** Whether a value typed for one still goes where, and as, the other says. */
export function isSameUse(one: Use, other: Use): boolean {
  return (
    one.site === other.site &&
    one.header.toLowerCase() === other.header.toLowerCase() &&
    one.before === other.before
  );
}

/**
 * Every problem with `secrets` but those of their reasons: `sites` are the version's named sites,
 * undefined when it names none, and `asksForHome` whether it asks to reach the home network.
 */
export function secretProblems(
  secrets: Readonly<Record<string, unknown>>,
  sites: readonly string[] | undefined,
  asksForHome: boolean,
): string[] {
  const entries = Object.entries(secrets);
  return [
    ...(entries.length > SECRETS
      ? [`A tool names at most ${SECRETS} secrets, and this one names ${entries.length}.`]
      : []),
    ...(entries.length > 0 && sites === undefined
      ? [`A tool with a secret names the sites it uses. Give "sites", {} for none.`]
      : []),
    ...entries.flatMap(([name, given]) =>
      secretProblemsOf(name, given, sites ?? [], asksForHome).map(
        (problem) => `The secret ${JSON.stringify(name)}: ${problem}`,
      ),
    ),
  ];
}

const FORM = `It is { "site": "api.example.com", "header": "Authorization", "before": "Bearer ", "why": "To read your prices." }, "before" left out for nothing.`;

function secretProblemsOf(
  name: string,
  given: unknown,
  sites: readonly string[],
  asksForHome: boolean,
): string[] {
  const problems: string[] = [];
  if (name.trim() !== name || name === "" || name.length > SECRET_NAME_LENGTH) {
    problems.push(`Its name has 1 to ${SECRET_NAME_LENGTH} characters, with no space around them.`);
  }
  if (/[\p{Cc}[\]]/u.test(name)) problems.push("Its name is one line, without [ or ].");
  if (typeof given !== "object" || given === null || Array.isArray(given)) {
    return [...problems, FORM];
  }
  const { site, header, before = "" } = given as Readonly<Record<string, unknown>>;
  if (Object.keys(given).some((field) => !FIELDS.includes(field))) problems.push(FORM);
  if (typeof site !== "string") problems.push(`It needs "site", the one it is for.`);
  else problems.push(...siteProblems(site, sites, asksForHome));
  if (typeof header !== "string" || !isValidHeader(header, "")) {
    problems.push(`It needs "header", the name of the header it goes in.`);
  } else if (isSetByTheOffice(header)) {
    problems.push(`The Office sets the header ${header} itself.`);
  }
  if (
    typeof before !== "string" ||
    before.length > BEFORE_LENGTH ||
    !isValidHeader("before", before)
  ) {
    problems.push(`"before" is what a header can hold, of at most ${BEFORE_LENGTH} characters.`);
  }
  return problems;
}

function siteProblems(site: string, sites: readonly string[], asksForHome: boolean): string[] {
  if (!isForDevice({ site })) {
    return sites.includes(site)
      ? []
      : [
          `"site" is one of the names in "sites", or a device of the home network, such as http://192.168.1.20:8123.`,
        ];
  }
  const address = URL.canParse(site) ? new URL(site) : undefined;
  if (!address || !isWrittenAsHome(address)) {
    return [
      `A device is written by its IP address, or by a name with no dot or one ending in .local, .lan, .internal or .home.arpa. An internet site is written without https://.`,
    ];
  }
  return [
    ...(address.origin === site ? [] : [`Write the device as it is sent: "${address.origin}".`]),
    ...(asksForHome ? [] : [`A device needs "reach-home-network" in "access".`]),
  ];
}

/** What is wrong with a value a user typed, in words for them; undefined when it can be kept. */
export function secretValueProblem(value: string): string | undefined {
  if (value === "") return "Type the secret.";
  if (value.length > SECRET_VALUE_LENGTH) {
    return `A secret has at most ${SECRET_VALUE_LENGTH} characters.`;
  }
  if (/[\r\n]/.test(value)) return "A secret is one line.";
  // A header loses them on its way, so the site would repeat a value the mask doesn't know.
  if (value.trim() !== value) return "A secret has no space before or after it.";
  return isValidHeader("secret", value)
    ? undefined
    : "It has a character that can't be sent in a header.";
}
