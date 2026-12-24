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
  ACCOUNT_COMMENT,
  nameInComment,
  openingLines,
  pasteableBlock,
  placesOf,
  quoted,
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

const KEY_TYPE = /^[a-z0-9@.-]+$/;
const KEY = /^[A-Za-z0-9+/]+={0,3}$/;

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
    "# Stands for an exclamation mark, which some shells would replace as this is pasted.",
    `bang=$(printf '\\041')`,
    ...openingLines(account, places),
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
    ...setUpFunction(programs, asRoot[0]?.operation),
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

const FILE_FUNCTIONS = [
  "# Writes a file of root's: its path, its mode, then its lines.",
  "write_file() {",
  "  local path=$1 mode=$2",
  "  shift 2",
  `  printf '%s\\n' "$@" >"$path"`,
  `  chown root:root "$path"`,
  `  chmod "$mode" "$path"`,
  "}",
  "",
  "make_folder() {",
  `  mkdir "$1"`,
  `  chown root:root "$1"`,
  `  chmod 00755 "$1"`,
  "}",
  "",
  "# Puts the folder made beside it in place of the one there, whole.",
  "put_in_place() {",
  `  rm -rf -- "$1.old"`,
  `  if [[ -e $1 || -L $1 ]]; then mv -T -- "$1" "$1.old"; fi`,
  `  mv -T -- "$1.new" "$1"`,
  `  rm -rf -- "$1.old"`,
  "}",
  "",
  "clear_unfinished() {",
  `  rm -rf -- "$folder.new" "$home.new" "$sudoers.new"`,
  "}",
  "",
];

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

function writeScript(name: string, lines: readonly string[]): string[] {
  return [
    `  write_file "$folder.new/${name}" 755 \\`,
    ...lines.map((line, at) => `    ${quoted(line)}${at === lines.length - 1 ? "" : " \\"}`),
  ];
}

function sudoersFunction(
  operations: readonly Operation[],
  account: string,
  places: ServerPlaces,
): string[] {
  if (operations.length === 0) {
    return ["write_sudoers() {", "  : # No command runs as root.", "}", ""];
  }
  const { folder } = placesOf(account, places);
  const rules = operations.map(
    (operation) => `${account} ALL=(root) NOPASSWD: ${folder}/${operation} ""`,
  );
  return [
    "# Lets the account run these files as root, with no argument, and nothing else. sudo reads no",
    "# file with a dot in its name, so it is checked before it counts.",
    "write_sudoers() {",
    "  local lines=(",
    ...rules.map((rule) => `    ${quoted(rule)}`),
    "  )",
    `  if grep -Eqrs '^[^#]*[[:blank:],]requiretty' ${quoted(places.sudoersFile)} ${quoted(places.sudoersFolder)}; then`,
    `    lines+=(${quoted(`Defaults:${account} !requiretty`)})`,
    "  fi",
    `  write_file "$sudoers.new" 440 "\${lines[@]}"`,
    `  visudo -cf "$sudoers.new" >/dev/null || stop 'visudo refuses the sudoers file.'`,
    "}",
    "",
  ];
}

function accountFunctions({ account, publicKey }: ServerSetup, places: ServerPlaces): string[] {
  if (!KEY_TYPE.test(publicKey.type) || !KEY.test(publicKey.key)) {
    throw new Error("The Installed app's public key isn't one.");
  }
  const { folder } = placesOf(account, places);
  const keyLine = `restrict,command="${folder}/guard" ${publicKey.type} ${publicKey.key}`;
  return [
    "# A password of * matches none, but unlike a locked account it lets the key in.",
    "make_account() {",
    "  if [[ -z $entry ]]; then",
    '    useradd --system --user-group --no-create-home --home-dir "$home" --shell /bin/sh \\',
    `      --comment ${quoted(ACCOUNT_COMMENT)} "$account"`,
    "  fi",
    `  usermod --shell /bin/sh --password '*' "$account"`,
    "}",
    "",
    "write_home() {",
    `  mkdir -p "\${home%/*}"`,
    `  make_folder "$home.new"`,
    `  make_folder "$home.new/.ssh"`,
    `  write_file "$home.new/.ssh/authorized_keys" 644 \\`,
    `    ${quoted(keyLine)}`,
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

/** They only read the ssh server's settings, and say what the user is to change there. */
const SSH_SERVER_FUNCTIONS = [
  "# Whether a setting of the ssh server names one of these.",
  "ssh_setting_names() {",
  "  local setting=$1 name values pattern each patterns",
  "  shift",
  "  while read -r name values; do",
  '    [[ $name == "$setting" ]] || continue',
  `    read -ra patterns <<<"$values"`,
  `    for pattern in "\${patterns[@]}"; do`,
  `      for each in "$@"; do`,
  "        # shellcheck disable=SC2053 # The setting's * and ? are wildcards.",
  "        [[ $each == ${pattern%%@*} ]] && return 0",
  "      done",
  "    done",
  '  done <<<"$ssh_settings"',
  "  return 1",
  "}",
  "",
  'ssh_has_setting() { grep -q "^$1 " <<<"$ssh_settings"; }',
  "",
  "advise() { printf '%s\\n' \"To do: $1 Then reload the ssh server.\"; }",
  "",
  "# This changes no setting of the ssh server, and says when one keeps the account out.",
  "advise_on_ssh_server() {",
  "  local groups group",
  `  ssh_settings=$(sshd -T -C "user=$account,host=localhost,addr=127.0.0.1" 2>/dev/null) ||`,
  "    ssh_settings=$(sshd -T 2>/dev/null) || {",
  `    printf '%s\\n' "The ssh server's settings could not be read. If they let only some users in, add $account."`,
  "    return 0",
  "  }",
  `  read -ra groups <<<"$(id -Gn "$account")"`,
  `  group=$(id -gn "$account")`,
  `  if ssh_has_setting allowusers && ! ssh_setting_names allowusers "$account"; then`,
  `    advise "the ssh server lets only some users in. Add $account to its AllowUsers."`,
  "  fi",
  `  if ssh_has_setting allowgroups && ! ssh_setting_names allowgroups "\${groups[@]}"; then`,
  `    advise "the ssh server lets only some groups in. Add $group to its AllowGroups."`,
  "  fi",
  `  if ssh_setting_names denyusers "$account"; then`,
  `    advise "the ssh server's DenyUsers keeps $account out. Take it out of there."`,
  "  fi",
  `  if ssh_setting_names denygroups "\${groups[@]}"; then`,
  `    advise "the ssh server's DenyGroups keeps the group $group out. Take it out of there."`,
  "  fi",
  `  if ssh_has_setting authorizedkeysfile &&`,
  `    ! grep -Eq '^authorizedkeysfile (.* )?(%h/)?\\.ssh/authorized_keys( |$)' <<<"$ssh_settings"; then`,
  `    advise "the ssh server reads no .ssh/authorized_keys. Add it to its AuthorizedKeysFile."`,
  "  fi",
  "}",
  "",
];

function setUpFunction(programs: readonly string[], anyAsRoot: Operation | undefined): string[] {
  const adviseOnSudo =
    anyAsRoot === undefined
      ? []
      : [
          `  sudo -n -l -U "$account" "$folder/${anyAsRoot}" >/dev/null 2>&1 ||`,
          `    printf '%s\\n' "To do: sudo does not read $sudoers. Add an includedir line for its folder to the sudoers file, with visudo."`,
        ];
  return [
    "set_up() {",
    "  set -eu",
    "  umask 022",
    `  stop_without ${programs.join(" ")}`,
    "  stop_unless_ours",
    `  if [[ -z $entry && -e $home && $(stat -c %u "$home") != 0 ]]; then`,
    `    stop "$home is here already, and is not The Office's."`,
    "  fi",
    "",
    "  # All is written and checked beside its place first.",
    "  trap clear_unfinished EXIT",
    "  clear_unfinished",
    "  write_programs",
    "  write_commands",
    "  write_sudoers",
    "  make_account",
    "  write_home",
    "  make_runs",
    "",
    "  # What ran as root before stops doing so before any command changes.",
    `  rm -f -- "$sudoers"`,
    `  put_in_place "$folder"`,
    `  if [[ -e $sudoers.new ]]; then mv -T -- "$sudoers.new" "$sudoers"; fi`,
    `  put_in_place "$home"`,
    `  if command -v restorecon >/dev/null; then restorecon -R "$home" "$folder" || :; fi`,
    "",
    "  advise_on_ssh_server",
    ...adviseOnSudo,
    `  printf '%s\\n' "$account is set up. Now press \\"Check the setup\\" in The Office."`,
    "}",
    "",
  ];
}
