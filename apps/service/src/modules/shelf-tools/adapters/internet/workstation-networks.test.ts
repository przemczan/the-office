import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { NetworkInterfaceInfo } from "node:os";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { placeOf } from "../../domain/address-rules.js";
import { readWorkstationNetworks } from "./workstation-networks.js";

const FIB_TRIE = `Main:
  +-- 0.0.0.0/0 3 0 5
     |-- 0.0.0.0
        /0 universe UNICAST
     +-- 192.168.1.0/24 2 0 1
        |-- 192.168.1.0
           /24 link UNICAST
        |-- 192.168.1.10
           /32 host LOCAL
        |-- 192.168.1.255
           /32 link BROADCAST
     |-- 127.0.0.0
        /8 host LOCAL
        /31 host LOCAL
     |-- 172.17.0.0
        /16 link UNICAST
     |-- 172.17.0.1
        /32 host LOCAL
     |-- 203.0.113.0
        /28 host LOCAL
`;
const ROUTE = `Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT
br0\t00000000\t0101A8C0\t0003\t0\t0\t0\t00000000\t0\t0\t0
br0\t0001A8C0\t00000000\t0001\t0\t0\t0\t00FFFFFF\t0\t0\t0
docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0
br-c0\t0000330A\t00000000\t0001\t0\t0\t0\t00F0FFFF\t0\t0\t0
br-lan\t000AA8C0\t00000000\t0001\t0\t0\t0\t00FFFFFF\t0\t0\t0
`;
const NOWHERE = "0".repeat(32);
const ipv6Route = (
  destination: string,
  prefix: string,
  flags: string,
  name: string,
  gateway = NOWHERE,
) =>
  `${destination.padEnd(32, "0")} ${prefix} ${NOWHERE} 00 ${gateway} 00000400 00000001 00000000 ${flags} ${name}`;
const IPV6_ROUTE = [
  ipv6Route("20010db800050000", "40", "00000001", "     br0"),
  ipv6Route("fd000d0c", "40", "00000001", " docker0"),
  ipv6Route("80", "01", "00000001", "     wg0"),
  ipv6Route("", "00", "00000003", "     br0", "fe800000000000000000000000000001"),
  ipv6Route("", "00", "00200200", "      lo"),
  ipv6Route("20010db8000500000000000000000000", "80", "80100001", "     br0"),
  ipv6Route("20010db8000500000000000000000077", "80", "80200001", "     br0"),
].join("\n");
const IF_INET6 = `20010db8000500000000000000000010 02 80 00 80      br0
fd000d0c000000000000000000000001 03 40 00 40  docker0
`;

const listed = (address: string, cidr: string): NetworkInterfaceInfo => ({
  address,
  cidr,
  netmask: "",
  mac: "",
  internal: false,
  family: "IPv4",
});

describe("readWorkstationNetworks", () => {
  let folder: string;
  const read = () =>
    readWorkstationNetworks({
      procFolder: join(folder, "proc"),
      sysFolder: join(folder, "sys"),
      interfaces: () => ({ br0: [listed("192.168.1.10", "192.168.1.10/24")] }),
    });
  async function write(path: string, text = ""): Promise<void> {
    const file = join(folder, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "workstation-networks-"));
    await write("proc/net/fib_trie", FIB_TRIE);
    await write("proc/net/route", ROUTE);
    await write("proc/net/ipv6_route", IPV6_ROUTE);
    await write("proc/net/if_inet6", IF_INET6);
    await write("sys/class/net/bonding_masters");
    // The home network's bridge, and a second one on a VLAN of a device.
    await write("sys/class/net/br0/bridge/bridge_id");
    await write("sys/class/net/br-lan/bridge/bridge_id");
    await write("sys/class/net/br-lan/brif/eth1.20/state");
    await write("sys/class/net/eth1.20/lower_eth1/device/vendor");
    await write("sys/class/net/eth1/device/vendor");
    // Bridges of containers, the first with none running.
    await write("sys/class/net/docker0/bridge/bridge_id");
    await write("sys/class/net/br-c0/bridge/bridge_id");
    await write("sys/class/net/br-c0/brif/veth1/state");
    await write("sys/class/net/veth1/ifindex");
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it("reads every address of the workstation, those of interfaces with no carrier too", async () => {
    const { ownAddresses } = await read();
    for (const address of [
      "192.168.1.10",
      "172.17.0.1",
      "2001:0db8:0005:0000:0000:0000:0000:0010",
      "2001:0db8:0005:0000:0000:0000:0000:0077",
      "fd00:0d0c:0000:0000:0000:0000:0000:0001",
    ]) {
      expect(ownAddresses).toContain(address);
    }
    expect(ownAddresses).not.toContain("192.168.1.255");
  });

  it("tells the networks only on the workstation from those that lead elsewhere", async () => {
    const networks = await read();
    const placeHere = (address: string) => placeOf(address, networks);
    expect(placeHere("172.17.0.2")).toBe("refused");
    expect(placeHere("10.51.15.2")).toBe("refused");
    expect(placeHere("fd00:d0c::2")).toBe("refused");
    expect(placeHere("203.0.113.3")).toBe("refused");
    expect(placeHere("192.168.1.11")).toBe("home-network");
    expect(placeHere("192.168.10.2")).toBe("home-network");
    expect(placeHere("2001:db8:5::99")).toBe("home-network");
    expect(placeHere("2606:4700::1")).toBe("internet");
    expect(placeHere("8000::1")).toBe("internet");
  });

  it("reads afresh each time", async () => {
    await read();
    await write("proc/net/if_inet6", "");
    expect((await read()).ownAddresses).not.toContain("fd00:0d0c:0000:0000:0000:0000:0000:0001");
  });

  it("goes by what there is when a file is missing", async () => {
    await rm(join(folder, "proc"), { recursive: true });
    await rm(join(folder, "sys"), { recursive: true });
    expect(await read()).toEqual({
      ownAddresses: ["192.168.1.10"],
      ownNetworks: [],
      interfaceNetworks: ["192.168.1.10/24"],
    });
  });

  it("rejects when a file is there and can't be read", async () => {
    await rm(join(folder, "proc/net/fib_trie"));
    await mkdir(join(folder, "proc/net/fib_trie"));
    await expect(read()).rejects.toThrow("EISDIR");
  });

  it("reads this workstation", async () => {
    const networks = await readWorkstationNetworks();
    expect(placeOf("127.0.0.1", networks)).toBe("refused");
    expect(placeOf("1.1.1.1", networks)).toBe("internet");
  });
});
