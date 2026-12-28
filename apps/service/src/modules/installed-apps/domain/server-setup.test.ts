import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runAnswerIn, setupAnswerIn } from "./guard-answers.js";
import {
  fingerprintOf,
  OPERATIONS,
  type Commands,
  type OperationCommand,
  type RunAs,
} from "./operations.js";
import {
  accountFor,
  removalCommandFor,
  SETUP_VERSION,
  setupCommandFor,
  type ServerSetup,
} from "./server-setup.js";
import { ANOTHER_ED25519_KEY, ED25519_KEY } from "./server.fixtures.js";
import { FakeServer, scriptOf } from "./setup-scripts/fake-server.fixtures.js";

const ACCOUNT = "office-shop-a1b2";
const RUN = "0f0e0d0c-0b0a-4908-8706-050403020100";
const ANOTHER_RUN = "1f0e0d0c-0b0a-4908-8706-050403020100";
const NO_COMMAND_FINGERPRINT = "0".repeat(64);

/** What would run part of itself, or end the block, were it not embedded as plain text. */
const HOSTILE_LINES = [
  "THE_OFFICE_SETUP",
  `echo 'single' "double" \`id\` $(id) $HOME \\ \\\\ \\n %s`,
  "'; touch pwned; '",
  "echo zażółć 🏢 wow!echo !! !$ end!",
  "-x # not an option",
];

function command(line: string, runAs: RunAs = "account"): OperationCommand {
  return { line, runAs, timeLimitSeconds: 30 };
}

function setupOf(commands: Commands, others: Partial<ServerSetup> = {}): ServerSetup {
  return {
    account: ACCOUNT,
    appName: "Shop",
    serverName: "nas",
    publicKey: ED25519_KEY,
    commands,
    ...others,
  };
}

/** What The Office asks the guard to start a change with. */
function start(operation: "restart" | "update", given: OperationCommand, runId = RUN): string {
  return `${operation} ${fingerprintOf(given)} ${runId}`;
}

/** An interactive shell replaces `!word` as it is pasted; `! `, `!=` and one ending a line it doesn't. */
const HISTORY_EXPANSION = /!(?![ =\n])/;

const shellcheckFound = spawnSync("shellcheck", ["--version"]).status === 0;

function shellcheck(script: string): string {
  return spawnSync("shellcheck", ["--shell=bash", "--severity=warning", "-"], {
    input: script,
    encoding: "utf8",
  }).stdout;
}

describe("the server setup", () => {
  let server: FakeServer;

  beforeEach(() => {
    server = new FakeServer();
  });
  afterEach(() => server.remove());

  function setUp(commands: Commands, others?: Partial<ServerSetup>) {
    const ran = server.paste(setupCommandFor(setupOf(commands, others), server.places));
    expect(ran).toMatchObject({ status: 0, stderr: "" });
    return ran.stdout;
  }

  const folder = () => join(server.places.programs, ACCOUNT);
  const sudoers = () => join(server.places.sudoersFolder, ACCOUNT);
  const authorizedKeys = () => join(server.places.homes, ACCOUNT, ".ssh/authorized_keys");

  async function run(line: string, runAs: RunAs = "account") {
    const status = command(line, runAs);
    setUp({ status });
    return runAnswerIn(await server.ask(ACCOUNT, `status ${fingerprintOf(status)}`));
  }

  describe("the block", () => {
    it("carries hostile lines and names as plain text", () => {
      const [status, logs, restart, backUp, update] = HOSTILE_LINES.map((line) => command(line));
      const hostileName = "\nTHE_OFFICE_SETUP\ntouch pwned; `id` $(id) !echo";
      const block = setupCommandFor(
        setupOf({ status, logs, restart, "back-up": backUp, update } as Commands, {
          appName: hostileName,
          serverName: hostileName,
        }),
      );

      expect(block.split("\n").filter((line) => line === "THE_OFFICE_SETUP")).toHaveLength(1);
      expect(block).not.toMatch(HISTORY_EXPANSION);
      expect(spawnSync("bash", ["-n"], { input: scriptOf(block), encoding: "utf8" }).stderr).toBe(
        "",
      );
    });

    it("refuses what no contract lets through: a second line, or another's account", () => {
      expect(() => setupCommandFor(setupOf({ status: command("a\nb") }))).toThrow("unprintable");
      expect(() => setupCommandFor(setupOf({}, { account: "root" }))).toThrow("no account");
      expect(() => removalCommandFor("office-a/../../etc")).toThrow("no account");
      expect(() => removalCommandFor("office-a\nid")).toThrow("no account");
      expect(removalCommandFor(accountFor("NotHomeAlone at home", "z9z9"))).toContain("z9z9");
    });

    it("does nothing when it was pasted in part", () => {
      const lines = setupCommandFor(setupOf({ status: command("true") }), server.places).split(
        "\n",
      );
      for (const kept of [1, 3, 20, 60, 120, lines.length - 2]) {
        server.paste(lines.slice(0, kept).join("\n"));
      }

      expect(server.calls().filter((call) => !/^(sudo|id -u)/.test(call))).toEqual([]);
      expect(existsSync(server.places.programs)).toBe(false);
    });

    it.skipIf(!shellcheckFound)("passes shellcheck, with all it writes", () => {
      const commands = { status: command("true"), update: command("true", "root") };
      setUp(commands);

      for (const name of ["guard", "run", "change", "keep", "status", "update"]) {
        expect(shellcheck(readFileSync(join(folder(), name), "utf8"))).toBe("");
      }
      expect(shellcheck(scriptOf(setupCommandFor(setupOf(commands))))).toBe("");
      expect(shellcheck(scriptOf(removalCommandFor(ACCOUNT)))).toBe("");
    });
  });

  describe("on the Server", () => {
    it("lets the key run the guard alone, and sudo run only the commands set as root", () => {
      setUp({ status: command("true"), restart: command("true", "root") });

      const { type, key } = ED25519_KEY;
      expect(readFileSync(authorizedKeys(), "utf8")).toBe(
        `restrict,command="${folder()}/guard" ${type} ${key}\n`,
      );
      expect(readFileSync(sudoers(), "utf8")).toBe(
        `${ACCOUNT} ALL=(root) NOPASSWD: ${folder()}/restart ""\n`,
      );
      expect(server.calls()).toContain(`usermod --shell /bin/sh --password * ${ACCOUNT}`);
      for (const path of [folder(), join(folder(), "guard"), authorizedKeys()]) {
        expect(statSync(path).mode & 0o022).toBe(0);
        expect(server.calls()).toContainEqual(
          expect.stringMatching(
            new RegExp(`^chown root:root ${path.replace(ACCOUNT, `${ACCOUNT}.new`)}$`),
          ),
        );
      }
    });

    it("comes to what the block says when it runs again, whatever was there", async () => {
      setUp({ status: command("echo one"), restart: command("true", "root") });
      appendFileSync(join(folder(), "guard"), "changed by hand");
      appendFileSync(authorizedKeys(), "another key\n");
      const logs = command("echo two");
      setUp({ logs }, { publicKey: ANOTHER_ED25519_KEY });

      expect(readdirSync(folder()).toSorted()).toEqual([
        "change",
        "guard",
        "keep",
        "logs",
        "logs.command",
        "logs.run-as",
        "run",
      ]);
      expect(existsSync(sudoers())).toBe(false);
      expect(readFileSync(authorizedKeys(), "utf8")).toContain(ANOTHER_ED25519_KEY.key);
      expect(readFileSync(authorizedKeys(), "utf8").trim().split("\n")).toHaveLength(1);
      expect(server.calls().filter((call) => call.startsWith("useradd"))).toHaveLength(1);
      expect(readdirSync(server.places.homes)).toEqual([ACCOUNT]);
      expect(setupAnswerIn(await server.ask(ACCOUNT, "check"))).toEqual({
        kind: "checked",
        version: SETUP_VERSION,
        fingerprints: { logs: fingerprintOf(logs) },
      });
    });

    it("changes nothing when a program is missing or the account is another's", () => {
      const block = setupCommandFor(setupOf({ status: command("true", "root") }), {
        ...server.places,
        searchPath: join(server.root, "stubs"),
      });
      const lacking = server.paste(block);
      server.setAccount(`${ACCOUNT}:x:1000:1000:Somebody:/home/somebody:/bin/bash\n`);
      const taken = server.paste(setupCommandFor(setupOf({}), server.places));
      const kept = server.paste(removalCommandFor(ACCOUNT, server.places));

      expect(lacking).toMatchObject({
        status: 1,
        stderr: expect.stringMatching(/lacks .*setsid.*\nNothing was changed\.\n$/),
      });
      for (const { status, stderr } of [taken, kept]) {
        expect(status).toBe(1);
        expect(stderr).toContain("did not make");
      }
      expect(existsSync(server.places.programs)).toBe(false);
      expect(server.calls().join("\n")).not.toMatch(/useradd|usermod|userdel|pkill/);
    });

    describe.each(["bash", "sh"] as const)("pasted into %s", (shell) => {
      it("runs without sudo for root, and through it for another user", () => {
        const setup = setupCommandFor(setupOf({ status: command("true") }), server.places);
        const removal = removalCommandFor(ACCOUNT, server.places);
        for (const block of [setup, removal]) {
          expect(server.paste(block, { as: "root", shell })).toMatchObject({
            status: 0,
            stderr: "",
          });
        }
        expect(server.calls()).not.toContain("sudo bash");

        for (const block of [setup, removal]) {
          expect(server.paste(block, { shell })).toMatchObject({ status: 0, stderr: "" });
        }
        expect(server.calls().filter((call) => call === "sudo bash")).toHaveLength(2);
      });
    });

    it("needs no sudo on the Server while no command runs as root", () => {
      const places = server.removeSudo();
      const block = setupCommandFor(setupOf({ status: command("true") }), places);
      const ran = server.paste(block, { as: "root", searchPath: places.searchPath });

      expect(ran).toMatchObject({ status: 0, stderr: "" });
    });

    it.each([
      ["apt-get", "run as root: apt-get update && apt-get install -y sudo"],
      ["zypper", "run as root: zypper --non-interactive install sudo"],
      ["dnf", "run as root: dnf install -y sudo"],
      ["yum", "run as root: yum install -y sudo"],
      ["pacman", "run as root: pacman -S --noconfirm sudo"],
      ["apk", "run as root: apk add sudo"],
      [undefined, "Install the package sudo with the package manager of this Server."],
    ])("says how to install the sudo it lacks, with %s", (packageManager, words) => {
      const places = server.removeSudo(packageManager);
      const block = setupCommandFor(setupOf({ status: command("true", "root") }), places);
      const { status, stderr } = server.paste(block, {
        as: "root",
        searchPath: places.searchPath,
      });

      expect(status).toBe(1);
      expect(stderr).toMatch(/^This Server lacks sudo visudo\. /);
      expect(stderr).toContain(`${words}\nNothing was changed.\n`);
      expect(existsSync(server.places.programs)).toBe(false);
    });

    it("tells a user who can't become root what to do", () => {
      const places = server.removeSudo();
      for (const block of [setupCommandFor(setupOf({}), places), removalCommandFor(ACCOUNT)]) {
        const { status, stderr } = server.paste(block, { searchPath: places.searchPath });

        expect(status).toBe(1);
        expect(stderr).toMatch(/has no sudo\. Sign in as root.*Nothing was changed\.\n$/);
      }
      expect(existsSync(server.places.programs)).toBe(false);
    });

    it("says that bash is missing, whoever pastes it", () => {
      const places = server.removeBash();
      const block = setupCommandFor(setupOf({}), places);
      for (const as of ["root", "user"] as const) {
        const { status, stderr } = server.paste(block, {
          as,
          shell: "sh",
          searchPath: places.searchPath,
        });

        expect(status).toBe(1);
        expect(stderr).toMatch(/^This Server lacks bash\..*Nothing was changed\.\n$/);
      }
    });

    it("says what the ssh server's settings need before the account gets in", () => {
      server.setSshSettings("allowusers anna\nallowusers offic?-x*\nallowgroups admins\n");
      const keptOut = setUp({});
      server.setSshSettings(
        "allowusers anna office-*@10.0.0.*\nauthorizedkeysfile .ssh/authorized_keys\n",
      );
      const letIn = setUp({});

      expect(keptOut).toContain(`Add ${ACCOUNT} to its AllowUsers.`);
      expect(keptOut).toContain(`Add ${ACCOUNT} to its AllowGroups.`);
      expect(letIn).toBe(`${ACCOUNT} is set up. Now press "Check the setup" in The Office.\n`);
    });

    it("lets sudo run without a terminal where the Server asks for one", () => {
      writeFileSync(server.places.sudoersFile, "Defaults    requiretty\n");
      setUp({ status: command("true", "root") });

      expect(readFileSync(sudoers(), "utf8")).toContain(`Defaults:${ACCOUNT} !requiretty\n`);
    });

    it("takes everything away, and again with nothing there", () => {
      setUp({ status: command("true", "root") });
      const removal = removalCommandFor(ACCOUNT, server.places);
      mkdirSync(join(server.places.programs, "office-other-c3d4"));

      for (const ran of [server.paste(removal), server.paste(removal)]) {
        expect(ran).toMatchObject({ status: 0, stderr: "" });
      }
      expect(readdirSync(server.places.homes)).toEqual([]);
      expect(readdirSync(server.places.sudoersFolder)).toEqual([]);
      expect(existsSync(server.places.runs)).toBe(false);
      expect(readdirSync(server.places.programs)).toEqual(["office-other-c3d4"]);
      expect(server.calls()).toContain(`pkill -KILL -u ${ACCOUNT}`);
      expect(server.calls().filter((call) => call.startsWith("userdel"))).toHaveLength(1);
    });
  });

  describe("the guard", () => {
    it("works out the fingerprints The Office does, of every operation set", async () => {
      const commands = Object.fromEntries(
        OPERATIONS.map((operation, at) => [
          operation,
          command(HOSTILE_LINES[at] ?? "", at % 2 === 0 ? "account" : "root"),
        ]),
      ) as Record<(typeof OPERATIONS)[number], OperationCommand>;
      setUp(commands);

      expect(setupAnswerIn(await server.ask(ACCOUNT, "check"))).toEqual({
        kind: "checked",
        version: SETUP_VERSION,
        fingerprints: Object.fromEntries(
          OPERATIONS.map((operation) => [operation, fingerprintOf(commands[operation])]),
        ),
      });
    });

    it("refuses and logs everything else, running nothing", async () => {
      const ran = join(server.root, "ran");
      const status = command(`touch '${ran}'`);
      const restart = command(`touch '${ran}'`);
      setUp({ status, restart });
      const right = `status ${fingerprintOf(status)}`;
      const requests = [
        "",
        "status",
        `status ${NO_COMMAND_FINGERPRINT}`,
        `logs ${fingerprintOf(status)}`,
        `restart ${fingerprintOf(restart)}`,
        `${right} more`,
        `${right}\n`,
        `${right}\nid`,
        `${right};id`,
        ` ${right}`,
        right.toUpperCase(),
        `restart ${fingerprintOf(restart)} ../../../../../../../../../../../etc/a`,
        `status ${fingerprintOf(status)} ${RUN}`,
        `restart ${NO_COMMAND_FINGERPRINT} ${RUN}`,
        `follow status ${RUN}`,
        `follow restart ${RUN}`,
        "check\n",
        "check;id",
        "check $(id)",
        "internal-sftp",
      ];

      const answers = await Promise.all(requests.map((request) => server.ask(ACCOUNT, request)));

      expect(answers.map((answer) => runAnswerIn(answer))).toEqual(
        requests.map(() => ({ kind: "refused", why: expect.any(String) })),
      );
      expect(answers.every(({ rest }) => rest === "")).toBe(true);
      expect(existsSync(ran)).toBe(false);
      const logged = server.calls().filter((call) => call.startsWith("logger"));
      expect(logged).toHaveLength(requests.length);
      expect(logged.join("\n")).toContain("unknown-request: check ??id?");
    });

    it("runs a command with no input, no terminal and none of the caller's variables", async () => {
      const line = [
        "pwd",
        "readlink /proc/self/fd/0",
        'echo "$HOME $USER ${LEAKED-none} ${SSH_ORIGINAL_COMMAND-none} $PAGER"',
        "ls /proc/self/fd | wc -l",
        "(: </dev/tty) 2>/dev/null || echo no terminal",
        "echo to stderr >&2",
        "printf 'no newline'",
        "false | true",
      ].join("; ");

      for (const runAs of ["account", "root"] as const) {
        expect(await run(line, runAs)).toEqual({
          kind: "ended",
          exitCode: 1,
          output: [
            "/",
            "/dev/null",
            "/home/runner runner none none cat",
            // Its three and the listing's own.
            "4",
            "no terminal",
            "to stderr",
            "no newline",
          ].join("\n"),
        });
      }
    });

    it("runs hostile lines exactly, and says how each ended", async () => {
      expect(await run(`echo 'a!b' "$((1+1))" \\\\ 'THE_OFFICE_SETUP' zażółć; exit 7`)).toEqual({
        kind: "ended",
        output: "a!b 2 \\ THE_OFFICE_SETUP zażółć\n",
        exitCode: 7,
      });
      expect(await run("-x")).toMatchObject({ kind: "ended", exitCode: 127 });
      expect(await run("kill -KILL $$")).toEqual({ kind: "ended", output: "", exitCode: 137 });
    });

    it("leaves nothing of a command that ended", async () => {
      const pids = join(server.root, "pids");

      expect(await run(`sleep 300 & echo $! >'${pids}'; echo done`)).toMatchObject({
        output: "done\n",
        exitCode: 0,
      });
      await expect.poll(() => runningOf(pids)).toEqual([]);
    });

    it.each([
      ["account", ""],
      ["root", `trap "" TERM; `],
    ] as const)(
      "ends the command run as %s, and all it started, once the connection closes",
      async (runAs, deafness) => {
        const pids = join(server.root, "pids");
        const status = command(
          `${deafness}(sleep 300 & echo $! >>'${pids}'; wait) & echo $$ $! >>'${pids}'; sleep 300`,
          runAs,
        );
        setUp({ status });

        const connection = server.connect(ACCOUNT, `status ${fingerprintOf(status)}`);
        await expect.poll(() => runningOf(pids)).toHaveLength(3);
        await wait(100);
        expect(runningOf(pids)).toHaveLength(3);
        connection.close();

        await expect.poll(() => runningOf(pids), { timeout: 5_000 }).toEqual([]);
        await connection.answer;
      },
    );
  });

  describe("a change", () => {
    it.each(["account", "root"] as const)(
      "run as %s has the environment every command has, and says how it ended",
      async (runAs) => {
        const update = command(
          'echo "$HOME ${LEAKED-none} $PAGER"; ls /proc/self/fd | wc -l; echo oops >&2; exit 3',
          runAs,
        );
        setUp({ update });

        expect(runAnswerIn(await server.ask(ACCOUNT, start("update", update)))).toEqual({
          kind: "ended",
          output: "/home/runner none cat\n4\noops\n",
          exitCode: 3,
        });
      },
    );

    it("goes on without its connection, and is followed again from its start", async () => {
      const go = join(server.root, "go");
      const update = command(
        `echo first; until [[ -e '${go}' ]]; do sleep 0.05; done; echo second; printf last`,
      );
      setUp({ update });
      const connection = server.connect(ACCOUNT, start("update", update));
      const output = join(server.places.runs, ACCOUNT, "update", `${RUN}.output`);
      await expect
        .poll(() => existsSync(output) && readFileSync(output, "utf8"), { timeout: 5_000 })
        .toBe("first\n");
      connection.close();
      expect(runAnswerIn(await connection.answer)).toMatchObject({ kind: "lost" });

      const following = server.ask(ACCOUNT, `follow update ${RUN}`);
      writeFileSync(go, "");

      const ended = { kind: "ended", output: "first\nsecond\nlast", exitCode: 0 };
      expect(runAnswerIn(await following)).toEqual(ended);
      expect(runAnswerIn(await server.ask(ACCOUNT, `follow update ${RUN}`))).toEqual(ended);
    });

    it("runs one at a time, once each, and keeps the newest of its operation", async () => {
      const go = join(server.root, "go");
      const ran = join(server.root, "ran");
      const update = command(
        `echo x >>'${ran}'; until [[ -e '${go}' ]]; do sleep 0.05; done; echo updated`,
      );
      const restart = command("echo restarted");
      setUp({ update, restart });
      const updating = server.ask(ACCOUNT, start("update", update));
      await expect.poll(() => existsSync(ran), { timeout: 5_000 }).toBe(true);

      const refused = await server.ask(ACCOUNT, start("restart", restart, ANOTHER_RUN));
      const again = server.ask(ACCOUNT, start("update", update));
      expect(runAnswerIn(refused)).toEqual({ kind: "refused", why: "busy" });
      writeFileSync(go, "");
      for (const answer of [await updating, await again]) {
        expect(runAnswerIn(answer)).toMatchObject({ kind: "ended", output: "updated\n" });
      }
      expect(readFileSync(ran, "utf8")).toBe("x\n");

      await server.ask(ACCOUNT, start("restart", restart));
      await server.ask(ACCOUNT, start("restart", restart, ANOTHER_RUN));
      const kept = readdirSync(join(server.places.runs, ACCOUNT, "restart")).toSorted();
      expect(kept).toEqual([`${ANOTHER_RUN}.exit`, `${ANOTHER_RUN}.output`]);
      expect(runAnswerIn(await server.ask(ACCOUNT, `follow restart ${RUN}`))).toEqual({
        kind: "refused",
        why: "no-run",
      });
    });

    it("says when what ran it is gone with no ending, as after a restart of the Server", async () => {
      const update = command("echo half; kill -KILL $PPID");
      setUp({ update });

      expect(runAnswerIn(await server.ask(ACCOUNT, start("update", update)))).toEqual({
        kind: "gone",
        output: "half\n",
      });
    });
  });
});

/** The processes named in a file that still run; one that ended but isn't reaped doesn't. */
function runningOf(pidsFile: string): string[] {
  if (!existsSync(pidsFile)) return [];
  const pids = readFileSync(pidsFile, "utf8").split(/\s+/).filter(Boolean);
  return pids.filter((pid) => {
    try {
      return !/^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, "utf8"));
    } catch {
      return false;
    }
  });
}
