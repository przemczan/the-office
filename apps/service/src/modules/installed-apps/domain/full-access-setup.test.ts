import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runAnswerIn, setupAnswerIn } from "./guard-answers.js";
import { fingerprintOf } from "./operations.js";
import {
  accountFor,
  FULL_ACCESS_SETUP_VERSION,
  fullAccessAccountFor,
  fullAccessCommandFor,
  removalCommandFor,
  setupCommandFor,
} from "./server-setup.js";
import { ANOTHER_ED25519_KEY, ED25519_KEY } from "./server.fixtures.js";
import { FakeServer, scriptOf } from "./setup-scripts/fake-server.fixtures.js";

const APP_ACCOUNT = "office-shop-a1b2";
const ACCOUNT = fullAccessAccountFor(APP_ACCOUNT);
const SETUP = {
  account: ACCOUNT,
  appName: "Shop",
  serverName: "test-bench",
  publicKey: ANOTHER_ED25519_KEY,
};

const shellcheckFound = spawnSync("shellcheck", ["--version"]).status === 0;

function shellcheck(script: string): string {
  return spawnSync("shellcheck", ["--shell=bash", "--severity=warning", "-"], {
    input: script,
    encoding: "utf8",
  }).stdout;
}

describe("Full access's setup on the Server", () => {
  let server: FakeServer;

  beforeEach(() => {
    server = new FakeServer();
  });
  afterEach(() => server.remove());

  const folder = () => join(server.places.programs, ACCOUNT);

  function turnOn(): void {
    const ran = server.paste(fullAccessCommandFor(SETUP, server.places));
    expect(ran).toMatchObject({ status: 0, stderr: "" });
  }

  async function run(line: string) {
    return runAnswerIn(await server.ask(ACCOUNT, "run", `${line}\n`));
  }

  it("makes a second account, whose key reaches its own guard and whose sudo runs one file", () => {
    turnOn();

    expect(readFileSync(join(server.places.homes, ACCOUNT, ".ssh/authorized_keys"), "utf8")).toBe(
      `restrict,command="${folder()}/guard" ${ANOTHER_ED25519_KEY.type} ${ANOTHER_ED25519_KEY.key}\n`,
    );
    expect(readFileSync(join(server.places.sudoersFolder, ACCOUNT), "utf8")).toBe(
      `${ACCOUNT} ALL=(root) NOPASSWD: ${folder()}/run ""\n`,
    );
  });

  it("fits the longest account name in what Linux takes", () => {
    const account = fullAccessAccountFor(accountFor("A very long name of an app", "z9z9"));

    expect(account.length).toBeLessThanOrEqual(32);
    expect(fullAccessCommandFor({ ...SETUP, account })).toContain(account);
  });

  it("answers the check with its version and no command", async () => {
    turnOn();

    expect(setupAnswerIn(await server.ask(ACCOUNT, "check"))).toEqual({
      kind: "checked",
      version: FULL_ACCESS_SETUP_VERSION,
      fingerprints: {},
    });
  });

  it("runs any line whole, as root, and says how it ended", async () => {
    turnOn();

    expect(await run(`echo 'a  b' "$((1 + 1))" \\\\ | cat; exit 3`)).toEqual({
      kind: "ended",
      output: "a  b 2 \\\n",
      exitCode: 3,
    });
    expect(server.calls()).toContain(`sudo -n -- ${folder()}/run`);
  });

  it("gives the command nothing to read and none of the connection's variables", async () => {
    turnOn();

    expect(await run('read -r word || echo "none ${LEAKED-unset}"')).toMatchObject({
      output: "none unset\n",
    });
  });

  it("never runs a line cut short by a lost connection", async () => {
    turnOn();
    const ran = join(server.root, "ran");
    const connection = server.connect(ACCOUNT, "run", `touch '${ran}'`);
    connection.close();

    expect(runAnswerIn(await connection.answer)).toMatchObject({ kind: "ended", exitCode: 2 });
    expect(existsSync(ran)).toBe(false);
  });

  it("ends the command, and what it started, once the connection closes", async () => {
    turnOn();
    const begun = join(server.root, "begun");
    const outlived = join(server.root, "outlived");
    const line = `(sleep 1.5; touch '${outlived}') & touch '${begun}'; wait`;
    const connection = server.connect(ACCOUNT, "run", `${line}\n`);
    while (!existsSync(begun)) await wait(20);
    connection.close();
    await connection.answer;
    await wait(1700);

    expect(existsSync(outlived)).toBe(false);
  });

  it("refuses any other request, and logs what it was asked", async () => {
    turnOn();

    for (const request of ["", "bash", "run id", "status", "follow update"]) {
      expect(runAnswerIn(await server.ask(ACCOUNT, request))).toEqual({
        kind: "refused",
        why: "unknown-request",
      });
    }
    expect(server.calls().join("\n")).toContain("refused, unknown-request: run id");
  });

  it("leaves the operations' account as it is, turned on and taken away", async () => {
    const status = { line: "echo fine", runAs: "account", timeLimitSeconds: 30 } as const;
    const ofApp = { ...SETUP, account: APP_ACCOUNT, publicKey: ED25519_KEY, commands: { status } };
    server.paste(setupCommandFor(ofApp, server.places));
    // The stand-in Server holds one account's line at a time.
    server.setAccount("");
    turnOn();
    const removal = server.paste(removalCommandFor(ACCOUNT, server.places));

    expect(removal).toMatchObject({ status: 0, stderr: "" });
    expect(existsSync(folder())).toBe(false);
    expect(existsSync(join(server.places.homes, ACCOUNT))).toBe(false);
    expect(existsSync(join(server.places.sudoersFolder, ACCOUNT))).toBe(false);
    const answer = await server.ask(APP_ACCOUNT, `status ${fingerprintOf(status)}`);
    expect(runAnswerIn(answer)).toMatchObject({ output: "fine\n", exitCode: 0 });
  });

  it("changes nothing on a Server without sudo's checker, or pasted in part", () => {
    const block = fullAccessCommandFor(SETUP, server.places);
    server.paste(block.split("\n").slice(0, -2).join("\n"));
    writeFileSync(join(server.root, "stubs/visudo"), "#!/bin/bash\nexit 1\n");
    const refused = server.paste(block);

    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("Nothing was changed.");
    expect(existsSync(join(server.places.homes, ACCOUNT))).toBe(false);
    expect(existsSync(folder())).toBe(false);
  });

  it("runs for root without going through sudo, and says how to install the sudo it needs", () => {
    const block = fullAccessCommandFor(SETUP, server.places);
    expect(server.paste(block, { as: "root" })).toMatchObject({ status: 0, stderr: "" });
    expect(server.calls()).not.toContain("sudo bash");

    const places = server.removeSudo("apk");
    const lacking = server.paste(fullAccessCommandFor(SETUP, places), {
      as: "root",
      searchPath: places.searchPath,
    });
    expect(lacking.status).toBe(1);
    expect(lacking.stderr).toContain("lacks sudo visudo.");
    expect(lacking.stderr).toContain("apk add sudo\nNothing was changed.\n");
  });

  it("carries a hostile name as plain text", () => {
    const hostile = "\nTHE_OFFICE_FULL_ACCESS\ntouch pwned; `id` $(id) !echo";
    const block = fullAccessCommandFor({ ...SETUP, appName: hostile, serverName: hostile });

    expect(block.split("\n").filter((line) => line === "THE_OFFICE_FULL_ACCESS")).toHaveLength(1);
    expect(block).not.toMatch(/!(?![ =\n])/);
    const syntax = spawnSync("bash", ["-n"], { input: scriptOf(block), encoding: "utf8" });
    expect(syntax.stderr).toBe("");
  });

  it.skipIf(!shellcheckFound)("passes shellcheck, with all it writes", () => {
    turnOn();

    for (const name of ["guard", "run"]) {
      expect(shellcheck(readFileSync(join(folder(), name), "utf8"))).toBe("");
    }
    expect(shellcheck(scriptOf(fullAccessCommandFor(SETUP)))).toBe("");
  });
});
