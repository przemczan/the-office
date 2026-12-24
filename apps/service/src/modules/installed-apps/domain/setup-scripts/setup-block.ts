import type { HostKey } from "../../../office-identity/index.domain.js";
import {
  CHANGE_OPERATIONS,
  OPERATIONS,
  type Commands,
  type Operation,
  type OperationCommand,
} from "../operations.js";
import {
  changeScript,
  guardScript,
  keepScript,
  operationScript,
  runScript,
} from "./guard-scripts.js";
import {
  accountFunctions,
  BANG_LINES,
  FILE_FUNCTIONS,
  setUpFunction,
  SSH_SERVER_FUNCTIONS,
  sudoersFunction,
  writeScript,
} from "./setup-parts.js";
import {
  nameInComment,
  openingLines,
  pasteableBlock,
  quoted,
  runsLine,
  type ServerPlaces,
} from "./shell-text.js";

/** What the setup command puts on a Server for one Installed app (spec §2.18, "The setup"). */
export interface ServerSetup {
  readonly account: string;
  /** The Installed app's and its Server's names, for the lines that say what the command does. */
  readonly appName: string;
  readonly serverName: string;
  readonly publicKey: HostKey;
  readonly commands: Commands;
}

const PROGRAMS_NEEDED =
  "/bin/bash useradd usermod getent setsid sha256sum logger env id grep stat mkdir chown chmod mv rm flock tail head sleep".split(
    " ",
  );
const PROGRAMS_NEEDED_FOR_ROOT = ["sudo", "visudo"];

export function setupBlock(setup: ServerSetup, places: ServerPlaces): string {
  const { account, commands } = setup;
  const set = OPERATIONS.flatMap((operation) => {
    const command = commands[operation];
    return command === undefined ? [] : [{ operation, command }];
  });
  const asRoot = set.filter(({ command }) => command.runAs === "root");
  const programs = [...PROGRAMS_NEEDED, ...(asRoot.length > 0 ? PROGRAMS_NEEDED_FOR_ROOT : [])];
  return pasteableBlock("THE_OFFICE_SETUP", [
    ...introduction(setup),
    ...BANG_LINES,
    ...openingLines(account, places),
    runsLine(account, places),
    "",
    ...FILE_FUNCTIONS,
    ...commandFunctions(set, account, places),
    ...programsFunction(account, places),
    ...sudoersFunction(
      asRoot.map(({ operation }) => operation),
      account,
      places,
    ),
    ...accountFunctions(setup, places),
    ...runsFunction(commands),
    ...SSH_SERVER_FUNCTIONS,
    ...setUpFunction({
      programs,
      writes: [
        "write_programs",
        "write_commands",
        "write_sudoers",
        "make_account",
        "write_home",
        "make_runs",
      ],
      fileAsRoot: asRoot[0]?.operation,
      done: '$account is set up. Now press \\"Check the setup\\" in The Office.',
    }),
    "# Nothing above runs until this last line, so a block pasted in part does nothing.",
    "set_up",
  ]);
}

function introduction({ account, appName, serverName }: ServerSetup): string[] {
  return [
    `# Lets The Office run the commands of "${nameInComment(appName)}" on "${nameInComment(serverName)}", and nothing else.`,
    `# It makes the account ${account}, which has no password and only The Office's key for`,
    "# this app, and the files that key can reach. All of them belong to root.",
    "# It downloads nothing and holds no secret. Run it again at any time: it brings this Server",
    "# to what is written here, whatever was there.",
  ];
}

interface SetOperation {
  readonly operation: Operation;
  readonly command: OperationCommand;
}

function commandFunctions(
  set: readonly SetOperation[],
  account: string,
  places: ServerPlaces,
): string[] {
  const writes = set.flatMap(({ operation, command }) => [
    `  write_file "$folder.new/${operation}.command" 644 \\`,
    `    ${quoted(command.line)}`,
    `  write_file "$folder.new/${operation}.run-as" 644 ${command.runAs}`,
    ...writeScript(operation, operationScript(operation, account, places)),
  ]);
  return [
    "# The commands, each exactly as The Office shows it, and whom it runs as.",
    "write_commands() {",
    ...(writes.length > 0 ? writes : ["  : # None is set."]),
    "}",
    "",
  ];
}

function programsFunction(account: string, places: ServerPlaces): string[] {
  return [
    "# The guard, which is all the key can run, and what runs a command for it.",
    "write_programs() {",
    `  mkdir -p "\${folder%/*}"`,
    `  make_folder "$folder.new"`,
    ...writeScript("guard", guardScript(account, places)),
    ...writeScript("run", runScript(account, places)),
    ...writeScript("change", changeScript(account, places)),
    ...writeScript("keep", keepScript(account, places)),
    "}",
    "",
  ];
}

/**
 * Root writes only in folders of root's: in one the account could write to, a link would have root
 * write anywhere. What a change printed is for the account's group alone to read.
 */
function runsFunction(commands: Commands): string[] {
  const folders = CHANGE_OPERATIONS.flatMap((operation) => {
    const command = commands[operation];
    if (command === undefined) return [];
    return [`  make_runs_folder ${operation} ${command.runAs === "root" ? "root" : '"$account"'}`];
  });
  return [
    "# One operation's folder, made anew once it changes hands.",
    "make_runs_folder() {",
    `  local path="$runs/$1" owner=$2`,
    `  if [[ -e $path && $(stat -c %U "$path") != "$owner" ]]; then rm -rf -- "$path"; fi`,
    `  if [[ ! -e $path ]]; then mkdir "$path"; fi`,
    `  chown "$owner:root" "$path"`,
    `  chmod 00755 "$path"`,
    "}",
    "",
    "# Where a restart, a backup and an update leave what they printed and how they ended, for The",
    "# Office to follow. One still running is left as it is.",
    "make_runs() {",
    "  local group",
    `  group=$(id -gn "$account")`,
    `  mkdir -p "$runs"`,
    `  chown "root:$group" "$runs"`,
    `  chmod 00750 "$runs"`,
    `  : >>"$runs/lock"`,
    `  chown root:root "$runs/lock"`,
    `  chmod 644 "$runs/lock"`,
    ...folders,
    "}",
    "",
  ];
}
