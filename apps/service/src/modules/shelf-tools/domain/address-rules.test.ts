import { describe, expect, it } from "vitest";
import {
  isSameAddress,
  placeOf,
  strictestPlace,
  type WorkstationNetworks,
} from "./address-rules.js";

const NETWORKS: WorkstationNetworks = {
  ownAddresses: ["192.168.1.10", "203.0.113.7", "2001:db8:5::10"],
  ownNetworks: ["172.17.0.0/16", "fd00:d0c::/64"],
  interfaceNetworks: ["192.168.1.0/24", "198.51.100.0/25", "2001:db8:5::/64", "10.9.9.9/32"],
};
const placeHere = (address: string) => placeOf(address, NETWORKS);

describe("placeOf", () => {
  it.each([
    ["loopback", "127.0.0.1"],
    ["loopback", "127.8.9.10"],
    ["loopback", "::1"],
    ["any address", "0.0.0.0"],
    ["any address", "0.1.2.3"],
    ["any address", "::"],
    ["its own private address", "192.168.1.10"],
    ["its own public address", "203.0.113.7"],
    ["its own IPv6 address, written out", "2001:0db8:0005:0:0:0:0:0010"],
    ["a network only on the workstation", "172.17.0.2"],
    ["an IPv6 network only on the workstation", "fd00:d0c::2"],
    ["link-local", "169.254.169.254"],
    ["link-local", "fe80::1"],
    ["link-local", "febf::1"],
    ["multicast", "224.0.0.251"],
    ["multicast", "ff02::1"],
    ["reserved", "240.0.0.1"],
    ["broadcast", "255.255.255.255"],
    ["the broadcast address of an interface's network", "192.168.1.255"],
    ["the broadcast address of an interface's network", "198.51.100.127"],
    ["an address with a zone", "2606:4700::1%eth0"],
    ["no address", "example.com"],
    ["no address", ""],
    ["an unusual form", "0x7f.1"],
  ])("refuses %s, %s", (_kind, address) => {
    expect(placeHere(address)).toBe("refused");
  });

  it.each([
    "10.0.0.1",
    "10.9.9.9",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.11",
    "192.168.77.255",
    "100.64.0.1",
    "100.127.255.254",
    "fd12:3456::1",
    "198.51.100.5",
    "2001:db8:5::11",
  ])("counts %s as in the home network", (address) => {
    expect(placeHere(address)).toBe("home-network");
  });

  it.each([
    "1.1.1.1",
    "9.255.255.255",
    "172.15.0.1",
    "172.32.0.1",
    "192.169.0.1",
    "100.63.0.1",
    "100.128.0.1",
    "198.51.100.128",
    "223.255.255.255",
    "2606:4700:4700::1111",
    "2001:db8:6::1",
  ])("counts %s as on the internet", (address) => {
    expect(placeHere(address)).toBe("internet");
  });

  it.each([
    ["mapped", (hex: string) => `::ffff:${hex}`],
    ["compatible", (hex: string) => `::${hex}`],
    ["translated", (hex: string) => `::ffff:0:${hex}`],
    ["NAT64", (hex: string) => `64:ff9b::${hex}`],
    ["local NAT64", (hex: string) => `64:ff9b:1:2::${hex}`],
    ["6to4", (hex: string) => `2002:${hex}::1`],
    ["Teredo server", (hex: string) => `2001:0:${hex}:0:0:f7f7:f7f7`],
  ])("judges an IPv6 address by the IPv4 one it holds: %s", (_kind, holding) => {
    expect(placeHere(holding("7f00:1"))).toBe("refused");
    expect(placeHere(holding("a9fe:a9fe"))).toBe("refused");
    expect(placeHere(holding("ac11:2"))).toBe("refused");
    expect(placeHere(holding("c0a8:10a"))).toBe("refused");
    expect(placeHere(holding("c0a8:10b"))).toBe("home-network");
    expect(placeHere(holding("808:808"))).toBe("internet");
  });

  it("judges a Teredo address by its client's address too", () => {
    expect(placeHere("2001:0:808:808:0:0:80ff:fffe")).toBe("refused");
    expect(placeHere("2001:0:808:808:0:0:3f57:fef4")).toBe("home-network");
  });

  it("reads an IPv4 address written inside an IPv6 one", () => {
    expect(placeHere("::ffff:127.0.0.1")).toBe("refused");
    expect(placeHere("::ffff:8.8.8.8")).toBe("internet");
  });

  it("takes the stricter place when the IPv6 address itself is in one", () => {
    const at6to4 = { ...NETWORKS, ownNetworks: ["2002:808:808::/48"] };
    expect(placeOf("2002:808:808::1", at6to4)).toBe("refused");
  });

  it("answers nothing when a network of the workstation can't be read", () => {
    for (const network of ["10.0.0.0", "10.0.0.0/33", "nothing/8", "10.0.0.0/"]) {
      expect(() => placeOf("1.1.1.1", { ...NETWORKS, ownNetworks: [network] })).toThrow("read");
    }
  });
});

describe("strictestPlace", () => {
  it("puts refused before the home network, and that before the internet", () => {
    expect(strictestPlace(["internet", "home-network", "refused"])).toBe("refused");
    expect(strictestPlace(["internet", "home-network"])).toBe("home-network");
    expect(strictestPlace(["internet"])).toBe("internet");
  });
});

describe("isSameAddress", () => {
  it("compares addresses, not how they are written", () => {
    expect(isSameAddress("::ffff:7f00:1", "::ffff:127.0.0.1")).toBe(true);
    expect(isSameAddress("127.0.0.1", "::ffff:127.0.0.1")).toBe(false);
    expect(isSameAddress("none", "none")).toBe(false);
  });
});
