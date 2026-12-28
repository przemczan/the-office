// A folder standing in for a Server's `/`, with stubs on PATH for the commands that would change
// this machine, so the setup, the guard and the removal run for real, in bash, harming nothing.
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { ServerPlaces } from "./shell-text.js";

const PROCESS_PATH = process.env["PATH"] ?? "/usr/bin:/bin";

export interface Ran {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** What the guard answered, as the connection gives it to the domain. */
export interface Answered {
  readonly kind: "answered";
  readonly firstLine: string;
  readonly rest: string;
  readonly cutBytes: number;
  readonly timedOut: boolean;
}

export interface Connection {
  readonly answer: Promise<Answered>;
  /** The connection closes, as when The Office's ssh ends. */
  close(): void;
}

/** The script a pasted block gives to bash as root, without the block's own first and last lines. */
export function scriptOf(block: string): string {
  const lines = block.split("\n");
  return lines.slice(lines.findIndex((line) => line.includes("<<'")) + 1, -1).join("\n");
}

/** What the blocks use of this machine; the rest are stubs. */
const REAL_PROGRAMS =
  "bash setsid sha256sum env grep stat mkdir chmod mv rm rmdir flock tail head sleep cat".split(
    " ",
  );

export class FakeServer {
  readonly root = mkdtempSync(join(tmpdir(), "office-server-"));
  private readonly stubs = join(this.root, "stubs");
  readonly places: ServerPlaces = {
    homes: join(this.root, "home"),
    programs: join(this.root, "usr/local/lib/the-office"),
    runs: join(this.root, "var/lib/the-office-guard"),
    sudoersFile: join(this.root, "etc/sudoers"),
    sudoersFolder: join(this.root, "etc/sudoers.d"),
    searchPath: `${this.stubs}:${PROCESS_PATH}`,
  };

  constructor() {
    for (const folder of [this.stubs, this.places.homes, this.places.sudoersFolder]) {
      mkdirSync(folder, { recursive: true });
    }
    writeFileSync(this.places.sudoersFile, "");
    this.setAccount("");
    this.setSshSettings("port 22\n");
    this.writeStubs();
  }

  /** The account's line of the Server's users, none when empty. */
  setAccount(entry: string): void {
    writeFileSync(join(this.root, "passwd"), entry);
  }

  setSshSettings(settings: string): void {
    writeFileSync(join(this.root, "sshd-settings"), settings);
  }

  /**
   * Pastes a block into a shell, its `sudo` a stub, signed in as root or as another user. `shell`
   * is what stands in for the user's own.
   */
  paste(
    block: string,
    {
      as = "user",
      shell = "bash",
      searchPath = this.places.searchPath,
    }: { as?: "root" | "user"; shell?: "bash" | "sh"; searchPath?: string } = {},
  ): Ran {
    const { status, stdout, stderr } = spawnSync(`/bin/${shell}`, ["-c", block], {
      encoding: "utf8",
      env: {
        PATH: searchPath,
        HOME: this.root,
        ...(as === "user" && { SIGNED_IN_USER_ID: "1000" }),
      },
    });
    return { status, stdout, stderr };
  }

  /** Takes sudo away, leaving one package manager or none; answers the places its scripts search. */
  removeSudo(packageManager?: string): ServerPlaces {
    for (const name of ["sudo", "visudo"]) rmSync(join(this.stubs, name), { force: true });
    const { places, programs } = this.placesWith(REAL_PROGRAMS);
    if (packageManager !== undefined) symlinkSync("/bin/true", join(programs, packageManager));
    return places;
  }

  /** Takes bash away; answers the places its scripts search. */
  removeBash(): ServerPlaces {
    return this.placesWith(REAL_PROGRAMS.filter((name) => name !== "bash")).places;
  }

  /** The places with only the stubs and these of this machine's programs, linked in `programs`. */
  private placesWith(names: readonly string[]): { places: ServerPlaces; programs: string } {
    const programs = mkdtempSync(join(this.root, "programs-"));
    const { stdout } = spawnSync("bash", ["-c", `type -P ${names.join(" ")}`], {
      encoding: "utf8",
    });
    for (const path of stdout.trim().split("\n")) symlinkSync(path, join(programs, basename(path)));
    return { places: { ...this.places, searchPath: `${this.stubs}:${programs}` }, programs };
  }

  /** `input` is what the connection sends as it opens. */
  connect(account: string, request: string, input = ""): Connection {
    const guard = spawn(join(this.places.programs, account, "guard"), [], {
      env: {
        SSH_ORIGINAL_COMMAND: request,
        LEAKED: "leaked",
        BASH_ENV: join(this.root, "never-read"),
      },
      stdio: ["pipe", "pipe", "ignore"],
    });
    let output = "";
    guard.stdin.on("error", () => undefined);
    guard.stdin.write(input);
    guard.stdout.setEncoding("utf8");
    guard.stdout.on("data", (text: string) => (output += text));
    const answer = new Promise<Answered>((resolve, reject) => {
      guard.on("error", reject);
      guard.on("close", () => {
        const [firstLine = "", ...rest] = output.split("\n");
        resolve({
          kind: "answered",
          firstLine,
          rest: rest.join("\n"),
          cutBytes: 0,
          timedOut: false,
        });
      });
    });
    return { answer, close: () => guard.stdin.end() };
  }

  ask(account: string, request: string, input?: string): Promise<Answered> {
    return this.connect(account, request, input).answer;
  }

  /** The commands that would have changed the Server, or logged to it, one line each. */
  calls(): string[] {
    const log = join(this.root, "calls");
    return existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true });
  }

  private writeStubs(): void {
    const passwd = join(this.root, "passwd");
    this.stub("chown", "");
    this.stub("logger", "");
    this.stub("pkill", "exit 1");
    this.stub("restorecon", "");
    this.stub("usermod", "");
    this.stub("uname", "echo Linux");
    this.stub("visudo", `[[ -s $2 ]]`);
    this.stub("sshd", `cat '${join(this.root, "sshd-settings")}'`);
    this.stub("id", `if [[ $1 == -u ]]; then echo "\${SIGNED_IN_USER_ID:-0}"; else echo "$2"; fi`);
    this.stub(
      "useradd",
      `account=\${!#}
while [[ $1 != "$account" ]]; do
  [[ $1 == --home-dir ]] && home=$2
  [[ $1 == --comment ]] && comment=$2
  shift
done
echo "$account:x:64999:64999:$comment:$home:/bin/sh" >'${passwd}'`,
    );
    this.stub("userdel", `: >'${passwd}'`);
    // Asked by number for whom a command runs as, else by the account's name.
    this.stub(
      "getent",
      `if [[ $2 =~ ^[0-9]+$ ]]; then echo "runner:x:$2:$2::/home/runner:/bin/sh"; else grep "^$2:" '${passwd}'; fi`,
    );
    // Only root asks it for a unit; without one a change goes on in a session of its own.
    this.stub("systemd-run", "exit 1");
    // Root's scripts and the guard's calls, their options left out.
    this.stub(
      "sudo",
      `while [[ $1 == -* ]]; do [[ $1 == -l ]] && exit 0; shift; done
unset SIGNED_IN_USER_ID
exec "$@"`,
    );
  }

  private stub(name: string, body: string): void {
    const path = join(this.stubs, name);
    writeFileSync(
      path,
      `#!/bin/bash\nprintf '%s\\n' "${name} $*" >>'${join(this.root, "calls")}'\n${body}\n`,
    );
    chmodSync(path, 0o755);
  }
}
