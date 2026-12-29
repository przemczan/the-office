import { describe, expect, it } from "vitest";
import {
  EMULATOR_ARGUMENTS,
  guardedEmulatorCommand,
  guardRules,
  virtualDeviceFiles,
  type GuardedEmulatorStart,
} from "./guarded-emulator-start.js";

const START: GuardedEmulatorStart = {
  sdkFolder: "/opt/android-sdk",
  nodeExecutable: "/usr/bin/node",
  workstationNetworks: ["203.0.113.7/24"],
  guardTries: [{ address: "203.0.113.7", port: 4321 }],
  processors: [0, 1],
};

describe("the Android emulator's guard", () => {
  it("refuses every address that isn't the internet's, and the workstation's own public ones", () => {
    const rules = guardRules(START.workstationNetworks);
    for (const range of [
      "10.0.0.0/8",
      "100.64.0.0/10",
      "127.0.0.0/8",
      "169.254.0.0/16",
      "172.16.0.0/12",
      "192.168.0.0/16",
      "224.0.0.0/3",
      "203.0.113.7/24",
    ]) {
      expect(rules).toContain(range);
    }
    expect(rules).toContain("policy drop;");
    expect(rules.indexOf("@refused_addresses jump refuse")).toBeLessThan(
      rules.indexOf("meta nfproto ipv4 accept"),
    );
  });
});

describe("the Android emulator's start", () => {
  it("joins neither loopback and ends each process with its parent", () => {
    const { command, arguments: given } = guardedEmulatorCommand(START);
    const line = [command, ...given].join(" ");
    expect(line).toMatch(/^setpriv --pdeathsig KILL -- pasta /);
    expect(line).toContain("--no-map-gw");
    expect(line).toContain("-t none -u none -T none -U none");
    expect(line).toContain("-- setpriv --pdeathsig KILL -- unshare --pid --fork --kill-child=KILL");
  });

  it("sets and tests the guard before the emulator, which gets no capability", () => {
    const script = guardedEmulatorCommand(START).arguments.find((part) => part.includes("nft -f"));
    expect(script?.indexOf("nft -f")).toBeLessThan(script?.indexOf("exit 1") ?? -1);
    expect(script?.indexOf("exit 1")).toBeLessThan(script?.indexOf("unshare --pid") ?? -1);
    const emulator = guardedEmulatorCommand(START).arguments.find((part) =>
      part.includes("pivot_root"),
    );
    expect(emulator).toContain("\nenv -i ");
    expect(emulator).toContain("setpriv --bounding-set -all --inh-caps=-all --no-new-privs");
  });

  it("hides the forwarder from the emulator, as it sees the workstation's files", () => {
    const script = guardedEmulatorCommand(START).arguments.find((part) => part.includes("nft -f"));
    expect(script).toMatch(
      /-e '[^']*' &\nunshare --pid --fork --kill-child=KILL --mount .*"\$emulator_script"/,
    );
  });

  it("lets only the forwarder reach adb and the control, which has no password", () => {
    const port = EMULATOR_ARGUMENTS[EMULATOR_ARGUMENTS.indexOf("-grpc") + 1];
    const accepted = guardRules(START.workstationNetworks)
      .split("\n")
      .filter((rule) => rule.includes(`${port}`));

    expect(accepted.map((rule) => rule.trim())).toEqual([
      "ip saddr 127.0.0.2 ip daddr 127.0.0.1 tcp dport { 5555, 8554 } accept",
      "ip saddr 127.0.0.1 tcp sport { 5555, 8554 } ip daddr 127.0.0.2 accept",
    ]);
    const script = guardedEmulatorCommand(START).arguments.find((part) => part.includes("nft -f"));
    expect(script).toContain('{"adb.sock":5555,"screen.sock":8554}');
  });

  it("isn't made without an address to test the guard with", () => {
    expect(() => guardedEmulatorCommand({ ...START, guardTries: [] })).toThrow("1 to 9");
  });

  it("names the version's image in the virtual device", () => {
    const files = virtualDeviceFiles({
      platform: "android-37.2",
      tag: "google_apis",
      processor: "x86_64",
    });
    expect(files["home/avd/office.avd/config.ini"]).toContain(
      "image.sysdir.1=system-images/android-37.2/google_apis/x86_64/\n",
    );
  });
});
