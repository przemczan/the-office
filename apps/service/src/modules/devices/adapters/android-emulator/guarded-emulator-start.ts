/**
 * How an Android emulator is started behind its guard (spec §2.13.1, "The guard" and "What its
 * process sees"): the programs, the firewall's rules and the scripts, as text. Nothing here runs
 * anything.
 */

/** The emulator's own network, from a range that is never routed (RFC 2544). */
export const EMULATOR_NETWORK = {
  address: "198.18.0.2",
  prefixLength: 29,
  gateway: "198.18.0.1",
  nameServer: "198.18.0.3",
} as const;

/** The console's port, adb's beside it and the control's, all inside the emulator's own network. */
const CONSOLE_PORT = 5554;
const ADB_PORT = 5555;
/** gRPC's: it takes any command with no password, so only the guard keeps the app from it. */
const CONTROL_PORT = 8554;

/** The sockets in the emulator's folder, its only ways in, each with the port it leads to. */
export const ADB_SOCKET = "adb.sock";
export const SCREEN_SOCKET = "screen.sock";
const WAYS_IN = { [ADB_SOCKET]: ADB_PORT, [SCREEN_SOCKET]: CONTROL_PORT } as const;

/** What the forwarder connects from: an app's traffic never has it, so the guard lets it in. */
const FORWARDER_ADDRESS = "127.0.0.2";

/** Private, shared, loopback, link-local, multicast and other addresses that aren't the internet's. */
const REFUSED_RANGES = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "224.0.0.0/3",
] as const;

/** The name of the virtual device in its folder. */
const VIRTUAL_DEVICE = "office";
/** Where the emulator sees its own folder. */
const EMULATOR_HOME = "/emulator";

export interface GuardedEmulatorStart {
  readonly sdkFolder: string;
  /** The Node that runs the forwarder and the guard's test. */
  readonly nodeExecutable: string;
  /** The workstation's own IPv4 networks (`10.1.1.66/23`), refused even when they are public. */
  readonly workstationNetworks: readonly string[];
  /** What the guard's test tries, one address and port each: every one must be refused. */
  readonly guardTries: readonly { readonly address: string; readonly port: number }[];
  /** The processors it may use, by their numbers. */
  readonly processors: readonly number[];
}

/** The guard's rules, for `nft -f`. */
export function guardRules(workstationNetworks: readonly string[]): string {
  const refused = [...REFUSED_RANGES, ...workstationNetworks].join(", ");
  const waysIn = `{ ${Object.values(WAYS_IN).join(", ")} }`;
  const ownAddresses = `{ ${EMULATOR_NETWORK.address}, 127.0.0.1, ${FORWARDER_ADDRESS} }`;
  // A refusal is itself sent out, to the address that tried: dropped, the try would hang instead.
  return `table inet guard {
  counter refused { }
  set refused_addresses {
    type ipv4_addr; flags interval; auto-merge
    elements = { ${refused} }
  }
  chain refuse {
    meta l4proto tcp counter name refused reject with tcp reset
    reject with icmpx type admin-prohibited
  }
  chain output {
    type filter hook output priority 0; policy drop;
    ip daddr ${ownAddresses} tcp flags & rst == rst accept
    ip daddr ${ownAddresses} icmp type destination-unreachable accept
    ip saddr ${FORWARDER_ADDRESS} ip daddr 127.0.0.1 tcp dport ${waysIn} accept
    ip saddr 127.0.0.1 tcp sport ${waysIn} ip daddr ${FORWARDER_ADDRESS} accept
    ip daddr ${EMULATOR_NETWORK.nameServer} meta l4proto { tcp, udp } th dport 53 accept
    ip daddr @refused_addresses jump refuse
    meta nfproto ipv4 accept
    jump refuse
  }
}
`;
}

/** The virtual device's files, by their path in the emulator's folder. */
export function virtualDeviceFiles(image: {
  /** The platform's folder, such as `android-37.2`. */
  readonly platform: string;
  /** The image's folder, such as `google_apis`. */
  readonly tag: string;
  /** The processor's folder, such as `x86_64`. */
  readonly processor: string;
}): Readonly<Record<string, string>> {
  return {
    [`home/avd/${VIRTUAL_DEVICE}.ini`]: iniLines({
      "avd.ini.encoding": "UTF-8",
      path: `${EMULATOR_HOME}/avd/${VIRTUAL_DEVICE}.avd`,
      target: image.platform,
    }),
    [`home/avd/${VIRTUAL_DEVICE}.avd/config.ini`]: iniLines({
      "avd.ini.encoding": "UTF-8",
      AvdId: VIRTUAL_DEVICE,
      "abi.type": image.processor,
      "hw.cpu.arch": image.processor === "arm64-v8a" ? "arm64" : image.processor,
      "hw.cpu.ncore": "4",
      "hw.ramSize": "4096",
      "hw.lcd.width": "1080",
      "hw.lcd.height": "2400",
      "hw.lcd.density": "420",
      "hw.keyboard": "yes",
      "hw.gpu.enabled": "yes",
      "hw.gpu.mode": "swiftshader_indirect",
      "hw.camera.back": "none",
      "hw.camera.front": "none",
      "hw.audioInput": "no",
      "hw.audioOutput": "no",
      "hw.sdCard": "no",
      "image.sysdir.1": `system-images/${image.platform}/${image.tag}/${image.processor}/`,
      "tag.id": image.tag,
      "disk.dataPartition.size": "6G",
      "fastboot.forceColdBoot": "yes",
      showDeviceFrame: "no",
    }),
  };
}

function iniLines(values: Readonly<Record<string, string>>): string {
  return Object.entries(values)
    .map(([name, value]) => `${name}=${value}\n`)
    .join("");
}

/** Exits 0 only when none of the addresses given, `<address>:<port>` each, takes a connection. */
const GUARD_TEST = `
const net = require("node:net");
for (const place of process.argv.slice(1)) {
  const [host, port] = place.split(":");
  const socket = net.connect({ host, port: Number(port) });
  socket.setTimeout(3000, () => process.exit(1));
  socket.on("connect", () => process.exit(1));
  socket.on("error", () => socket.destroy());
}`;

/** Carries each connection to a socket of `WAYS_IN` to its port of the emulator. */
const FORWARDER = `
const net = require("node:net");
process.umask(0o177);
for (const [path, port] of Object.entries(${JSON.stringify(WAYS_IN)})) {
  net.createServer({ allowHalfOpen: true }, (client) => {
    const emulator = net.connect({ host: "127.0.0.1", port, localAddress: "${FORWARDER_ADDRESS}", allowHalfOpen: true });
    client.pipe(emulator).pipe(client);
    client.on("error", () => emulator.destroy());
    emulator.on("error", () => client.destroy());
  }).listen(path);
}`;

const OWN_PROCESS_SPACE: readonly string[] =
  "unshare --pid --fork --kill-child=KILL --mount --ipc --uts --".split(" ");

const NO_CAPABILITIES = "setpriv --bounding-set -all --inh-caps=-all --no-new-privs";

/** What the emulator's log says when the guard didn't hold, before anything of it started. */
export const GUARD_DIDNT_HOLD = "office: the guard didn't hold";
/** What the emulator's log says once Android is up. */
export const BOOT_COMPLETED = "Boot completed in ";

/**
 * Lays out what the emulator sees, a root of its own holding nothing else of the workstation, and
 * runs the emulator there. `$1` is the SDK's folder, the rest the processors and the emulator's
 * arguments. It stays the first process of its process space, as the emulator, being the first,
 * would be spared the signals that end it.
 */
const EMULATOR_SCRIPT = `set -eu
sdk=$1; processors=$2; shift 2
root=$PWD/root
mkdir -p "$root"
mount -t tmpfs -o mode=755 none "$root"
show() { mount --rbind "$1" "$root$1"; mount -o remount,bind,ro "$root$1"; }
for folder in /usr /bin /sbin /lib /lib32 /lib64; do
  if [ -L "$folder" ]; then ln -s "$(readlink "$folder")" "$root$folder"
  elif [ -d "$folder" ]; then mkdir "$root$folder"; show "$folder"; fi
done
mkdir -p "$root/etc" "$root/proc" "$root/dev/shm" "$root/tmp" "$root/run" "$root/sys/devices/system" "$root${EMULATOR_HOME}" "$root$sdk"
for entry in /etc/ld.so.cache /etc/fonts /etc/alternatives /etc/localtime; do
  [ -e "$entry" ] || continue
  if [ -d "$entry" ]; then mkdir "$root$entry"; else : > "$root$entry"; fi
  show "$entry"
done
echo "root:x:0:0:root:${EMULATOR_HOME}:/bin/sh" > "$root/etc/passwd"
for device in null zero full random urandom kvm; do
  : > "$root/dev/$device"; mount --bind "/dev/$device" "$root/dev/$device"
done
ln -s /proc/self/fd "$root/dev/fd"
mount -t tmpfs none "$root/dev/shm"
mount -t tmpfs none "$root/tmp"
mount -t proc proc "$root/proc"
show /sys/devices/system
show "$sdk"
mount --bind home "$root${EMULATOR_HOME}"
cd "$root"; mkdir old; pivot_root . old
cd ${EMULATOR_HOME}; umount -l /old; rmdir /old
env -i PATH=/usr/bin:/bin HOME=${EMULATOR_HOME} TMPDIR=/tmp ANDROID_HOME="$sdk" ANDROID_SDK_ROOT="$sdk" \\
  ANDROID_EMULATOR_HOME=${EMULATOR_HOME} ANDROID_AVD_HOME=${EMULATOR_HOME}/avd \\
  choom -n 1000 -- nice -n 10 taskset -c "$processors" ${NO_CAPABILITIES} \\
  "$sdk/emulator/emulator" "$@"
exit 0`;

/**
 * The first process of the guarded process space: sets the guard, tests it, then runs the forwarder
 * and the emulator; either's end is the end of both. The guard's own count proves it was the guard
 * that refused, not a closed port behind it. The emulator gets a process space of its own in it, as
 * the forwarder sees the workstation's files, which `/proc/<its pid>/root` would open to it.
 */
const GUARDED_SCRIPT = `set -eu
node=$1; rules=$2; tries=$3; emulator_script=$4; shift 4
printf %s "$rules" | nft -f -
if ! "$node" -e '${GUARD_TEST}' $tries ||
  ! nft list counter inet guard refused | grep -Eq "packets ([$(echo $tries | wc -w)-9]|[0-9]{2,}) "; then
  echo "${GUARD_DIDNT_HOLD}"; exit 1
fi
${NO_CAPABILITIES} "$node" -e '${FORWARDER}' &
${OWN_PROCESS_SPACE.join(" ")} bash -c "$emulator_script" emulator "$@" &
wait -n`;

/** What the emulator itself is told: with `-grpc`, never outside the guard (`CONTROL_PORT`). */
export const EMULATOR_ARGUMENTS: readonly string[] = [
  "-avd",
  VIRTUAL_DEVICE,
  "-no-window",
  "-no-audio",
  "-no-boot-anim",
  "-no-snapshot",
  "-no-metrics",
  "-gpu",
  "swiftshader_indirect",
  "-port",
  String(CONSOLE_PORT),
  "-grpc",
  String(CONTROL_PORT),
  "-dns-server",
  EMULATOR_NETWORK.nameServer,
];

const ENDS_WITH_ITS_PARENT: readonly string[] = ["setpriv", "--pdeathsig", "KILL", "--"];

/** The network's one door. The four `none` matter: by default pasta joins both loopbacks. */
const PASTA: readonly string[] = [
  "pasta --config-net -4 --no-map-gw -q -f -t none -u none -T none -U none",
  `-a ${EMULATOR_NETWORK.address} -n ${EMULATOR_NETWORK.prefixLength}`,
  `-g ${EMULATOR_NETWORK.gateway} --dns-forward ${EMULATOR_NETWORK.nameServer}`,
].flatMap((words) => words.split(" "));

/**
 * The command that starts it, to run in its folder with nothing but `PATH` in its environment.
 * Each process ends with its parent, a hard kill included, so none is left behind.
 */
export function guardedEmulatorCommand(start: GuardedEmulatorStart): {
  readonly command: string;
  readonly arguments: readonly string[];
} {
  if (start.guardTries.length === 0 || start.guardTries.length > 9) {
    throw new Error("The emulator's guard is tested with 1 to 9 addresses.");
  }
  const [command = "setpriv", ...rest] = ENDS_WITH_ITS_PARENT;
  return {
    command,
    arguments: [
      ...rest,
      ...PASTA,
      "--",
      ...ENDS_WITH_ITS_PARENT,
      ...OWN_PROCESS_SPACE,
      "bash",
      "-c",
      GUARDED_SCRIPT,
      "guarded",
      start.nodeExecutable,
      guardRules(start.workstationNetworks),
      start.guardTries.map((tried) => `${tried.address}:${tried.port}`).join(" "),
      EMULATOR_SCRIPT,
      start.sdkFolder,
      start.processors.join(","),
      ...EMULATOR_ARGUMENTS,
    ],
  };
}
