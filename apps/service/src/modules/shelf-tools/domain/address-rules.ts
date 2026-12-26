import { isIP } from "node:net";

/** Where a request to an address would go (spec §2.19, "The internet"). */
export type AddressPlace = "refused" | "home-network" | "internet";

/** What the workstation's own network interfaces say, as addresses and networks such as `10.0.0.0/8`. */
export interface WorkstationNetworks {
  /** Every address of the workstation itself. */
  readonly ownAddresses: readonly string[];
  /** The networks that exist only on the workstation, such as its containers'. */
  readonly ownNetworks: readonly string[];
  /** Every network one of its interfaces is on, those that exist only on it included. */
  readonly interfaceNetworks: readonly string[];
}

interface Address {
  readonly family: 4 | 6;
  readonly value: bigint;
}

interface Network extends Address {
  readonly prefix: number;
}

const IPV4_MASK = 0xffff_ffffn;

/** Loopback, "any address", link-local, multicast, and the reserved range with broadcast in it. */
const REFUSED_NETWORKS = [
  "0.0.0.0/8",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "224.0.0.0/4",
  "240.0.0.0/4",
  "::/128",
  "::1/128",
  "fe80::/10",
  "ff00::/8",
].map(networkOf);

const HOME_NETWORKS = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "100.64.0.0/10",
  "fc00::/7",
].map(networkOf);

const lastBits = (value: bigint): bigint => value & IPV4_MASK;

/** The kinds of IPv6 address that hold IPv4 ones, and where in the address each holds them. */
const HOLDING_IPV4: readonly {
  readonly network: Network;
  readonly held: readonly ((value: bigint) => bigint)[];
}[] = [
  { network: networkOf("::/96"), held: [lastBits] },
  { network: networkOf("::ffff:0:0/96"), held: [lastBits] },
  { network: networkOf("::ffff:0:0:0/96"), held: [lastBits] },
  // NAT64, by its well-known prefix and by the one for local use.
  { network: networkOf("64:ff9b::/96"), held: [lastBits] },
  { network: networkOf("64:ff9b:1::/48"), held: [lastBits] },
  // 6to4.
  { network: networkOf("2002::/16"), held: [(value) => (value >> 80n) & IPV4_MASK] },
  // Teredo holds its server's address, and its client's with every bit turned.
  {
    network: networkOf("2001::/32"),
    held: [(value) => (value >> 64n) & IPV4_MASK, (value) => lastBits(value) ^ IPV4_MASK],
  },
];

/**
 * Where the address is. One that can't be read, with a zone among them, is refused; an IPv6 address
 * holding an IPv4 one is in the stricter place of the two. Throws for networks that can't be read.
 */
export function placeOf(address: string, networks: WorkstationNetworks): AddressPlace {
  const parsed = parseAddress(address);
  if (parsed === undefined) return "refused";
  const interfaceNetworks = networks.interfaceNetworks.map(networkOf);
  const ownAddresses = networks.ownAddresses.map(readAddress);
  const refused = [...REFUSED_NETWORKS, ...networks.ownNetworks.map(networkOf)];
  const home = [...HOME_NETWORKS, ...interfaceNetworks];

  const places = [parsed, ...heldIpv4Addresses(parsed)].map((one): AddressPlace => {
    const isRefused =
      ownAddresses.some((own) => isSame(own, one)) ||
      refused.some((network) => holds(network, one)) ||
      interfaceNetworks.some((network) => isBroadcastOf(network, one));
    if (isRefused) return "refused";
    return home.some((network) => holds(network, one)) ? "home-network" : "internet";
  });
  return strictestPlace(places);
}

/** The strictest of the places; the internet for none. */
export function strictestPlace(places: readonly AddressPlace[]): AddressPlace {
  if (places.includes("refused")) return "refused";
  return places.includes("home-network") ? "home-network" : "internet";
}

/** Whether the two are one address, however each is written. */
export function isSameAddress(one: string, other: string): boolean {
  const first = parseAddress(one);
  const second = parseAddress(other);
  return first !== undefined && second !== undefined && isSame(first, second);
}

function heldIpv4Addresses(address: Address): readonly Address[] {
  return HOLDING_IPV4.filter(({ network }) => holds(network, address)).flatMap(({ held }) =>
    held.map((read): Address => ({ family: 4, value: read(address.value) })),
  );
}

function isSame(one: Address, other: Address): boolean {
  return one.family === other.family && one.value === other.value;
}

function holds(network: Network, address: Address): boolean {
  const freeBits = BigInt(bitsOf(network.family) - network.prefix);
  return (
    network.family === address.family && network.value >> freeBits === address.value >> freeBits
  );
}

/** A network of one or two addresses has no broadcast address. */
function isBroadcastOf(network: Network, address: Address): boolean {
  if (network.family !== 4 || network.prefix > 30 || !holds(network, address)) return false;
  const hostMask = (1n << BigInt(32 - network.prefix)) - 1n;
  return (address.value & hostMask) === hostMask;
}

function bitsOf(family: 4 | 6): number {
  return family === 4 ? 32 : 128;
}

function networkOf(text: string): Network {
  const [address = "", prefixText = ""] = text.split("/");
  const parsed = readAddress(address);
  const prefix = Number(prefixText);
  if (!/^\d+$/.test(prefixText) || prefix > bitsOf(parsed.family)) {
    throw new Error("A network of the workstation can't be read.");
  }
  return { ...parsed, prefix };
}

function readAddress(text: string): Address {
  const address = parseAddress(text);
  if (address === undefined) throw new Error("An address of the workstation can't be read.");
  return address;
}

function parseAddress(text: string): Address | undefined {
  if (text.includes("%")) return undefined;
  switch (isIP(text)) {
    case 4:
      return { family: 4, value: joined(text.split(".").map(Number), 8n) };
    case 6:
      return { family: 6, value: joined(ipv6Groups(text), 16n) };
    default:
      return undefined;
  }
}

/** The eight groups of an IPv6 address `isIP` accepted, the ones `::` leaves out filled in. */
function ipv6Groups(text: string): readonly number[] {
  const [head = "", tail] = text.split("::");
  const before = groupsOf(head);
  if (tail === undefined) return before;
  const after = groupsOf(tail);
  const leftOut = Array.from({ length: 8 - before.length - after.length }, () => 0);
  return [...before, ...leftOut, ...after];
}

function groupsOf(text: string): readonly number[] {
  if (text === "") return [];
  return text.split(":").flatMap((group) => {
    if (!group.includes(".")) return [Number.parseInt(group, 16)];
    const [first = 0, second = 0, third = 0, fourth = 0] = group.split(".").map(Number);
    return [first * 256 + second, third * 256 + fourth];
  });
}

function joined(parts: readonly number[], bitsEach: bigint): bigint {
  return parts.reduce((value, part) => (value << bitsEach) | BigInt(part), 0n);
}
