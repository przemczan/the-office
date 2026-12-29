// The emulator check (docs/spec/2.13.1-android-emulator.md, "How it is tested"): what only a real
// Android emulator on this workstation proves. Run by hand, `npm run emulator-check`, after
// `npm run build` and with an Android SDK, when the emulator, pasta or how it is started changes.
import { execFile, execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer, type AddressInfo, type Server } from "node:net";
import { networkInterfaces } from "node:os";
import { createInterface, type Interface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import {
  descendantsOf,
  processSpaceOf,
  programOf,
  statusOf,
  stillRunning,
  type KnownProcess,
} from "./processes.ts";
import { repositoryFile } from "./repository.ts";

const ADB = "/opt/android-sdk/platform-tools/adb";
/** An adb server of the check's own, so it never meets the workstation's. */
const ADB_SERVER_PORT = "45037";
const OUT = repositoryFile("tools/emulator-check/out");
const EMULATORS = `${OUT}/emulators`;
const NO_CAPABILITY = "0000000000000000";
const FIRST_KILLED_OUT_OF_MEMORY = "1000";
/** What none of the emulator's processes may see of the workstation's files. */
const HIDDEN = ["var", "home", "root", "opt/the-office"];

interface Host {
  readonly process: ChildProcess;
  readonly version: string;
  readonly bootSeconds: number;
  /** The size of its first picture, or "lost". */
  readonly screen: string;
  readonly serial: string;
  /** Every process of the emulator, the helper left out. */
  readonly emulator: readonly KnownProcess[];
}

let failures = 0;

function check(what: string, holds: boolean, found = ""): void {
  if (!holds) failures += 1;
  console.log(`${holds ? "ok  " : "FAIL"}  ${what}${found === "" ? "" : `: ${found}`}`);
}

async function listen(server: Server, host: string): Promise<number> {
  server.listen(0, host);
  await once(server, "listening");
  return (server.address() as AddressInfo).port;
}

/** The host's one JSON line, past what the service's adapter logs. */
function readyLineOf(lines: Interface): Promise<string> {
  return new Promise((ready) => {
    lines.on("line", (line) => {
      if (line.startsWith("{")) ready(line);
    });
  });
}

async function startHost(officePort: number, id: string): Promise<Host> {
  const host = spawn(
    process.execPath,
    [repositoryFile("tools/emulator-check/src/emulator-host.ts"), EMULATORS, `${officePort}`, id],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  const line = await Promise.race([
    readyLineOf(createInterface({ input: host.stdout })),
    once(host, "exit").then(() => {
      throw new Error("The emulator didn't start.");
    }),
  ]);
  const ready = JSON.parse(line) as Omit<Host, "process" | "emulator"> & {
    helperPid: number;
  };
  const emulator = descendantsOf(host.pid ?? 0).filter(({ pid }) => pid !== ready.helperPid);
  return { ...ready, process: host, emulator };
}

const run = promisify(execFile);

async function adb(...given: string[]): Promise<string> {
  const env = { PATH: process.env["PATH"], HOME: OUT, ANDROID_ADB_SERVER_PORT: ADB_SERVER_PORT };
  try {
    const { stdout, stderr } = await run(ADB, given, { env, timeout: 30_000 });
    return `${stdout}${stderr}`.trim();
  } catch (error) {
    return `failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

async function reaches(serial: string, address: string, port: number): Promise<boolean> {
  const tried = `sleep 1 | nc -w 4 ${address} ${port} >/dev/null 2>&1 && echo reached || echo refused`;
  const answer = await adb("-s", serial, "shell", tried);
  // adb gone would otherwise read as an address the guard refused.
  if (answer !== "reached" && answer !== "refused") {
    throw new Error(`Whether an app reaches ${address}:${port} isn't known: ${answer}`);
  }
  return answer === "reached";
}

async function untilGone(processes: readonly KnownProcess[]): Promise<KnownProcess[]> {
  for (let waited = 0; waited < 5000 && stillRunning(processes).length > 0; waited += 100) {
    await delay(100);
  }
  return stillRunning(processes);
}

/** Every TCP socket that listens on the workstation, as `ss` names its program. */
function listeners(): string[] {
  return execFileSync("ss", ["-ltnpH"]).toString().trim().split("\n");
}

function checkProcesses(processes: readonly KnownProcess[]): void {
  const programs = processes.map(programOf);
  const machine = processes.find((_, index) => /qemu/.test(programs[index] ?? ""));
  check("Android's machine runs", machine !== undefined, programs.join(", "));
  if (machine === undefined) return;
  check(
    "it holds no capability and can gain none",
    statusOf(machine, "CapEff") === NO_CAPABILITY &&
      statusOf(machine, "CapBnd") === NO_CAPABILITY &&
      statusOf(machine, "NoNewPrivs") === "1",
  );
  const score = readFileSync(`/proc/${machine.pid}/oom_score_adj`, "utf8").trim();
  check("it is the first ended when memory runs out", score === FIRST_KILLED_OUT_OF_MEMORY, score);
  const root = `/proc/${machine.pid}/root`;
  check(
    "the workstation's files are hidden from it",
    HIDDEN.every((folder) => !existsSync(`${root}/${folder}`)) &&
      ["run", "tmp"].every((folder) => !existsSync(`${root}/${folder}/docker.sock`)),
    readdirSync(root).join(" "),
  );
  // Through `/proc/<pid>/root` it would see the files of any process it sees.
  const seeingFiles = processes.filter(({ pid }) => existsSync(`/proc/${pid}/root/var`));
  check(
    "nor does it see a process that sees them",
    seeingFiles.length > 0 &&
      seeingFiles.every((other) => processSpaceOf(other) !== processSpaceOf(machine)),
    seeingFiles.map(programOf).join(", "),
  );
  const variables = readFileSync(`/proc/${machine.pid}/environ`, "utf8").split("\0");
  check("it gets none of the check's own variables", !variables.includes("EMULATOR_CHECK=secret"));
}

async function checkNetwork(serial: string, officePort: number): Promise<void> {
  // Android's network comes up some seconds after its boot: without this, a refusal proves nothing.
  let internet = false;
  for (let tries = 0; tries < 30 && !internet; tries += 1) {
    internet = await reaches(serial, "1.1.1.1", 443).catch(() => false);
  }
  check("an app reaches the internet", internet);
  check("an app reaches it by name", await reaches(serial, "example.com", 443));

  const own = Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter(({ family, internal }) => family === "IPv4" && !internal)
    .map(({ address }) => address);
  const refused: [string, number][] = [
    ...own.map((address): [string, number] => [address, officePort]),
    ["10.0.2.2", officePort],
    ["198.18.0.1", officePort],
    ["10.0.2.2", 5554],
    ["10.0.2.2", 5555],
    ["198.18.0.2", 5555],
    ["10.0.2.2", 8554],
    ["198.18.0.2", 8554],
  ];
  const gateway = /via (\S+)/.exec(execFileSync("ip", ["route", "show", "default"]).toString());
  if (gateway?.[1] !== undefined) refused.push([gateway[1], 80]);
  const reached = await Promise.all(
    refused.map(([address, port]) => reaches(serial, address, port)),
  );
  for (const [index, [address, port]] of refused.entries()) {
    check(`an app doesn't reach ${address}:${port}`, reached[index] === false);
  }
}

async function checkProjectServer(serial: string): Promise<void> {
  const server = createServer((socket) => socket.end("hello from the Project's server\n"));
  const port = await listen(server, "127.0.0.1");
  await adb("-s", serial, "reverse", "tcp:8080", `tcp:${port}`);
  const answer = await adb("-s", serial, "shell", "sleep 1 | nc -w 4 127.0.0.1 8080");
  check(
    "an app reaches the Project's server through adb reverse",
    answer.startsWith("hello"),
    answer,
  );
  server.close();
}

if (!existsSync(ADB)) throw new Error(`The check needs ${ADB}.`);
process.env["EMULATOR_CHECK"] = "secret";
rmSync(OUT, { recursive: true, force: true });
mkdirSync(EMULATORS, { recursive: true });

// The Office's stand-in, on every address of the workstation: whatever reached it, would answer.
let reachedOffice = 0;
const office = createServer((socket) => {
  reachedOffice += 1;
  socket.end();
});
const officePort = await listen(office, "0.0.0.0");
try {
  const listeningBefore = listeners().length;
  const first = await startHost(officePort, "first");
  console.log(`${first.version} booted in ${first.bootSeconds} s`);
  checkProcesses(first.emulator);
  check("its screen comes", first.screen === "540 × 1200", first.screen);
  check(
    "nothing listens on the workstation for it but the helper",
    listeners().length === listeningBefore + 1,
  );
  check("adb connects", /connected to/.test(await adb("connect", first.serial)));
  await delay(1000);
  const booted = await adb("-s", first.serial, "shell", "getprop sys.boot_completed");
  check("Android is up", booted === "1", booted);
  const pushed = `${OUT}/pushed`;
  execFileSync("dd", ["if=/dev/urandom", `of=${pushed}`, "bs=1M", "count=64", "status=none"]);
  await adb("-s", first.serial, "push", pushed, "/data/local/tmp/pushed");
  const sum = execFileSync("sha256sum", [pushed]).toString().split(" ")[0] ?? "";
  const arrived = await adb("-s", first.serial, "shell", "sha256sum /data/local/tmp/pushed");
  check("64 MB pushed through the relay arrive whole", arrived.startsWith(sum));
  await checkProjectServer(first.serial);
  await checkNetwork(first.serial, officePort);
  check("nothing reached The Office's port", reachedOffice === 0, `${reachedOffice}`);

  first.process.kill("SIGKILL");
  const left = await untilGone(first.emulator);
  check("a hard kill of The Office leaves none", left.length === 0, left.map(programOf).join(", "));

  // Its folder is left, which the next start's sweep deletes.
  check("its folder is left for the sweep", existsSync(`${EMULATORS}/first`));
  await adb("kill-server");
  const second = await startHost(officePort, "second");
  check("the sweep deleted it", !existsSync(`${EMULATORS}/first`));
  await adb("connect", second.serial);
  await delay(1000);
  const kept = await adb("-s", second.serial, "shell", "ls /data/local/tmp");
  check("the next one starts clean", !/pushed/.test(kept), kept);
  second.process.stdin?.end();
  await once(second.process, "exit");
  check("shut down, none of its processes is left", stillRunning(second.emulator).length === 0);
  check("nor its folder", !existsSync(`${EMULATORS}/second`));
} finally {
  await adb("kill-server");
  office.close();
  rmSync(OUT, { recursive: true, force: true });
}
console.log(failures === 0 ? "Every check passed." : `${failures} failed.`);
process.exit(failures === 0 ? 0 : 1);
