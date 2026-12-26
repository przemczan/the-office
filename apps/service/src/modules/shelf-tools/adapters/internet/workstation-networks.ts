import { access, readdir, readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import type { WorkstationNetworks } from "../../domain/address-rules.js";

export interface WorkstationSources {
  readonly procFolder: string;
  readonly sysFolder: string;
  readonly interfaces: typeof networkInterfaces;
}

const THIS_WORKSTATION: WorkstationSources = {
  procFolder: "/proc",
  sysFolder: "/sys",
  interfaces: networkInterfaces,
};

/** A network one interface is on or leads to, such as `172.17.0.0/16` on `docker0`. */
interface InterfaceNetwork {
  readonly interfaceName: string;
  readonly network: string;
}

interface Ipv6Route extends InterfaceNetwork {
  readonly prefix: number;
  readonly flags: number;
  readonly hasGateway: boolean;
}

// The kernel's flags of an IPv6 route (linux/ipv6_route.h).
const REJECTING = 0x0200;
const ANYCAST = 0x0010_0000;
const LOCAL = 0x8000_0000;

/** A broader route on an interface is a tunnel's share of the internet, not a network it is on. */
const BROADEST_IPV6_NETWORK = 48;

/** The names container engines give the workstation's end of a container's own link. */
const CONTAINER_LINK_NAME = /^(veth|cali)/;

/**
 * Reads the workstation's addresses and networks afresh. `os.networkInterfaces()` leaves out an
 * interface with no carrier, such as `docker0` with no container, while its address still answers, so
 * the kernel's own tables are read too.
 *
 * A file that isn't there says nothing (IPv6 switched off, a container without `/sys`); any other
 * failure to read rejects, for the request to be refused rather than sent unchecked.
 */
export async function readWorkstationNetworks(
  sources: WorkstationSources = THIS_WORKSTATION,
): Promise<WorkstationNetworks> {
  const kernelTable = (name: string) => textOf(join(sources.procFolder, "net", name));
  const [ipv4Table, ipv4RouteTable, ipv6RouteTable, ipv6AddressTable] = await Promise.all([
    kernelTable("fib_trie"),
    kernelTable("route"),
    kernelTable("ipv6_route"),
    kernelTable("if_inet6"),
  ]);
  const ipv4Local = ipv4LocalNetworks(ipv4Table);
  const ipv4Routes = ipv4RoutesOf(ipv4RouteTable);
  const ipv6Routes = ipv6RoutesOf(ipv6RouteTable);
  const ipv6Local = ipv6Routes.filter(isLocal).map(({ network }) => network);
  const interfaceNetworks = [
    ...listedNetworks(sources.interfaces()),
    ...ipv6AddressesOf(ipv6AddressTable),
  ];

  const ledTo = [...ipv4Routes, ...ipv6Routes.filter((route) => !isLocal(route))];
  const defaultInterfaces = new Set(
    ledTo.filter(isDefaultRoute).map(({ interfaceName }) => interfaceName),
  );
  const onlyHere = await interfacesOnlyHere(sources.sysFolder, defaultInterfaces);
  const own = [...ipv4Local, ...ipv6Local];

  return {
    ownAddresses: unique([
      ...interfaceNetworks.map(({ network }) => addressIn(network)),
      ...own.filter(isOneAddress).map(addressIn),
    ]),
    ownNetworks: unique([
      ...own.filter((network) => !isOneAddress(network)),
      ...[...interfaceNetworks, ...ledTo]
        .filter(({ interfaceName }) => onlyHere.has(interfaceName))
        .map(({ network }) => network),
    ]),
    interfaceNetworks: unique([
      ...interfaceNetworks.map(({ network }) => network),
      // An address given by DHCPv6 stands alone (/128); the network it is on is only a route.
      ...ipv6Routes.filter(isNetworkItIsOn).map(({ network }) => network),
    ]),
  };
}

function listedNetworks(
  interfaces: ReturnType<typeof networkInterfaces>,
): readonly InterfaceNetwork[] {
  return Object.entries(interfaces).flatMap(([name, addresses = []]) =>
    addresses.map(({ address, cidr, family }) => ({
      // A second IPv4 address may be listed under a label, such as `docker0:1`.
      interfaceName: name.split(":")[0] ?? name,
      network: cidr ?? `${address}/${family === "IPv4" ? 32 : 128}`,
    })),
  );
}

/** The networks `fib_trie` marks as the workstation's own, each prefix line below its address's. */
function ipv4LocalNetworks(table: string): readonly string[] {
  return [...table.matchAll(/\|--\s+([\d.]+)((?:\n\s+\/\d+ .*)+)/g)].flatMap(
    ([, address = "", prefixLines = ""]) =>
      [...prefixLines.matchAll(/\/(\d+) \S+ LOCAL\b/g)].map(
        ([, prefix = ""]) => `${address}/${prefix}`,
      ),
  );
}

function ipv4RoutesOf(table: string): readonly InterfaceNetwork[] {
  return rowsOf(table)
    .slice(1)
    .map(([interfaceName = "", destination = "", , , , , , mask = ""]) => ({
      interfaceName,
      network: `${ipv4From(destination)}/${prefixOf(mask)}`,
    }));
}

function ipv6RoutesOf(table: string): readonly Ipv6Route[] {
  return rowsOf(table)
    .map((columns) => {
      const [destination = "", prefixText = "", , , gateway = "", , , , flags = ""] = columns;
      const prefix = Number.parseInt(prefixText, 16);
      return {
        interfaceName: columns[9] ?? "",
        network: `${ipv6From(destination)}/${prefix}`,
        prefix,
        flags: Number.parseInt(flags, 16),
        hasGateway: /[^0]/.test(gateway),
      };
    })
    .filter(({ flags }) => (flags & REJECTING) === 0);
}

function ipv6AddressesOf(table: string): readonly InterfaceNetwork[] {
  return rowsOf(table).map(([address = "", , prefix = "", , , interfaceName = ""]) => ({
    interfaceName,
    network: `${ipv6From(address)}/${Number.parseInt(prefix, 16)}`,
  }));
}

function isLocal({ flags }: Ipv6Route): boolean {
  return (flags & (LOCAL | ANYCAST)) !== 0;
}

function isNetworkItIsOn(route: Ipv6Route): boolean {
  return !isLocal(route) && !route.hasGateway && route.prefix >= BROADEST_IPV6_NETWORK;
}

function isDefaultRoute({ network }: InterfaceNetwork): boolean {
  return network.endsWith("/0");
}

/**
 * The interfaces whose networks exist only on the workstation: a bridge with no way out through its
 * ports, and a container's own link. One the default route goes through leads elsewhere, whatever it
 * looks like: the workstation may itself be a container, its only link a virtual one.
 */
async function interfacesOnlyHere(
  sysFolder: string,
  defaultInterfaces: ReadonlySet<string>,
): Promise<ReadonlySet<string>> {
  const folder = join(sysFolder, "class", "net");
  const candidates = (await namesIn(folder)).filter((name) => !defaultInterfaces.has(name));
  const onlyHere = await Promise.all(
    candidates.map(async (name) => {
      if (CONTAINER_LINK_NAME.test(name)) return true;
      if (!(await exists(join(folder, name, "bridge")))) return false;
      return !(await leadsOutside(folder, name, defaultInterfaces));
    }),
  );
  return new Set(candidates.filter((_name, index) => onlyHere[index]));
}

/** Whether the interface is a device, or is made on one: a bridge's port may be a VLAN or a bond. */
async function leadsOutside(
  folder: string,
  name: string,
  defaultInterfaces: ReadonlySet<string>,
): Promise<boolean> {
  if (defaultInterfaces.has(name) || (await exists(join(folder, name, "device")))) return true;
  const [entries, ports] = await Promise.all([
    namesIn(join(folder, name)),
    namesIn(join(folder, name, "brif")),
  ]);
  const madeOn = entries
    .filter((entry) => entry.startsWith("lower_"))
    .map((entry) => entry.slice("lower_".length));
  const below = await Promise.all(
    unique([...ports, ...madeOn]).map((lower) => leadsOutside(folder, lower, defaultInterfaces)),
  );
  return below.includes(true);
}

function rowsOf(table: string): readonly (readonly string[])[] {
  return table
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.trim().split(/\s+/));
}

/** `/proc/net/route` prints an IPv4 address as a number, its last byte first. */
function ipv4From(hexadecimal: string): string {
  return bytesOf(hexadecimal).toReversed().join(".");
}

function prefixOf(mask: string): number {
  return bytesOf(mask)
    .map((byte) => byte.toString(2).replaceAll("0", "").length)
    .reduce((sum, ones) => sum + ones, 0);
}

function bytesOf(hexadecimal: string): readonly number[] {
  return (hexadecimal.match(/../g) ?? []).map((byte) => Number.parseInt(byte, 16));
}

function ipv6From(hexadecimal: string): string {
  return (hexadecimal.match(/.{4}/g) ?? []).join(":");
}

function addressIn(network: string): string {
  return network.split("/")[0] ?? network;
}

function isOneAddress(network: string): boolean {
  return network.endsWith(network.includes(":") ? "/128" : "/32");
}

function unique(texts: readonly string[]): readonly string[] {
  return [...new Set(texts)];
}

function textOf(path: string): Promise<string> {
  return unlessMissing(readFile(path, "utf8"), "");
}

function namesIn(folder: string): Promise<readonly string[]> {
  return unlessMissing<readonly string[]>(readdir(folder), []);
}

function exists(path: string): Promise<boolean> {
  return unlessMissing(
    access(path).then(() => true),
    false,
  );
}

/** An interface may also go away between two reads, and `/sys/class/net` holds a plain file or two. */
async function unlessMissing<Value>(reading: Promise<Value>, otherwise: Value): Promise<Value> {
  try {
    return await reading;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return otherwise;
    throw error;
  }
}
