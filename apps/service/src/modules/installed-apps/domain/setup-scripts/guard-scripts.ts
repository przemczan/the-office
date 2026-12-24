import { GUARD_WORD } from "../guard-answers.js";
import {
  CHANGE_OPERATIONS,
  OPERATIONS,
  type LookOperation,
  type Operation,
} from "../operations.js";
import { placesOf, type ServerPlaces } from "./shell-text.js";

/** The version of the setup this release writes; the guard answers its own. */
export const SETUP_VERSION = 2;

/** The version of the setup that makes Full access's account. */
export const FULL_ACCESS_SETUP_VERSION = 1;

/** The operations the guard starts inside the connection. */
const LOOKS: readonly LookOperation[] = ["status", "logs"];
const CHANGES = CHANGE_OPERATIONS.join("|");
const FINGERPRINT = "[0-9a-f]{64}";
/** A run's id, which names its files: no dot and no slash, so it leads nowhere else. */
const RUN_ID = "[0-9a-f-]{36}";
/** What `change` exits with when another change of the app holds the lock. */
const BUSY = 75;

/**
 * What the account's key runs, whatever is asked over ssh. `-p` keeps bash from reading functions
 * and start-up files out of the environment.
 */
export function guardScript(account: string, places: ServerPlaces): string[] {
  const { folder, runs } = placesOf(account, places);
  return [
    "#!/bin/bash -p",
    `# The Office's guard: the only thing the key of ${account} can run here, whatever is asked.`,
    "# It answers which commands are set up, and runs one only when it is still the one asked for.",
    `export LC_ALL=C PATH="${places.searchPath}"`,
    `folder="${folder}"`,
    `runs="${runs}"`,
    ...guardFunctions(account, SETUP_VERSION),
    "# Worked out from the files each time, so it is always of what would run.",
    "fingerprint_of() {",
    "  local run_as line sum",
    `  [[ -f "$folder/$1.command" && -f "$folder/$1.run-as" ]] || return 1`,
    `  IFS= read -r run_as <"$folder/$1.run-as" || return 1`,
    `  IFS= read -r line <"$folder/$1.command" || return 1`,
    `  sum=$(printf "%s\\n%s" "$run_as" "$line" | env -i PATH="$PATH" sha256sum) || return 1`,
    `  printf "%s" "\${sum%% *}"`,
    "}",
    "",
    "check() {",
    "  local operation fingerprint",
    `  note "check"`,
    `  printf "%s\\n" "${GUARD_WORD} ${SETUP_VERSION} check"`,
    `  for operation in ${OPERATIONS.join(" ")}; do`,
    `    fingerprint=$(fingerprint_of "$operation") && printf "%s\\n" "$operation $fingerprint"`,
    "  done",
    "  exit 0",
    "}",
    "",
    "# Sets `sudo` to what the operation's command is run by, once it is the one asked for.",
    "allow() {",
    "  local operation=$1 asked=$2 fingerprint run_as",
    "  sudo=()",
    `  fingerprint=$(fingerprint_of "$operation") || refuse no-command`,
    `  [[ "$fingerprint" == "$asked" ]] || refuse other-command`,
    `  IFS= read -r run_as <"$folder/$operation.run-as"`,
    `  [[ "$run_as" == root ]] && sudo=(sudo -n --)`,
    `  note "$operation"`,
    "}",
    "",
    "run() {",
    "  local operation=$1 sudo",
    `  allow "$operation" "$2"`,
    `  printf "%s\\n" "${GUARD_WORD} ${SETUP_VERSION} started"`,
    `  env -i PATH="$PATH" "\${sudo[@]}" "$folder/$operation" 2>&1`,
    `  printf "\\n%s\\n" "${GUARD_WORD} ended $?"`,
    "  exit 0",
    "}",
    "",
    "# Starts a change apart from this connection. Its id goes by the input, as sudo lets the file",
    "# run with no argument alone.",
    "change() {",
    "  local operation=$1 id=$3 sudo",
    `  allow "$operation" "$2"`,
    `  env -i PATH="$PATH" "\${sudo[@]}" "$folder/$operation" <<<"$id" >/dev/null 2>&1`,
    "  case $? in",
    `    0) follow "$operation" "$id" ;;`,
    `    ${BUSY}) refuse busy ;;`,
    "    *) refuse not-started ;;",
    "  esac",
    "}",
    "",
    "# Prints what a change printed from its start, and goes on until it ends or this connection does.",
    "follow() {",
    `  local at="$runs/$1/$2" sent=0 size free code`,
    `  [[ -f "$at.output" ]] || refuse no-run`,
    `  note "follow $1"`,
    `  printf "%s\\n" "${GUARD_WORD} ${SETUP_VERSION} started"`,
    "  while :; do",
    "    # Asked in this order, so nothing printed before the end is missed: whether the lock is free,",
    "    # whether it ended, then the output.",
    `    free="" code=""`,
    `    flock -n -s "$runs/lock" true && free=1`,
    `    [[ -f "$at.exit" ]] && IFS= read -r code <"$at.exit"`,
    `    size=$(stat -c %s "$at.output" 2>/dev/null) || size=$sent`,
    "    if ((size > sent)); then",
    `      tail -c "+$((sent + 1))" "$at.output" | head -c "$((size - sent))"`,
    "      sent=$size",
    "    fi",
    `    if [[ -n "$code" ]]; then`,
    `      printf "\\n%s\\n" "${GUARD_WORD} ended $code"`,
    "      exit 0",
    "    fi",
    "    # Nothing runs it any more, and it left no ending: it was killed, or this Server restarted.",
    `    if [[ -n "$free" ]]; then`,
    `      printf "\\n%s\\n" "${GUARD_WORD} gone"`,
    "      exit 0",
    "    fi",
    "    # A second's wait that the connection's end cuts short.",
    "    read -r -N 1 -t 1 _",
    "    (($? > 128)) || exit 0",
    "  done",
    "}",
    "",
    `look="^(${LOOKS.join("|")}) (${FINGERPRINT})$"`,
    `change="^(${CHANGES}) (${FINGERPRINT}) (${RUN_ID})$"`,
    `follow="^follow (${CHANGES}) (${RUN_ID})$"`,
    `if [[ "$request" == check ]]; then`,
    "  check",
    `elif [[ "$request" =~ $look ]]; then`,
    `  run "\${BASH_REMATCH[1]}" "\${BASH_REMATCH[2]}"`,
    `elif [[ "$request" =~ $change ]]; then`,
    `  change "\${BASH_REMATCH[1]}" "\${BASH_REMATCH[2]}" "\${BASH_REMATCH[3]}"`,
    `elif [[ "$request" =~ $follow ]]; then`,
    `  follow "\${BASH_REMATCH[1]}" "\${BASH_REMATCH[2]}"`,
    "fi",
    "refuse unknown-request",
  ];
}

/** What a guard reads its request into, and how it logs and refuses one. */
function guardFunctions(account: string, version: number): string[] {
  return [
    `request="\${SSH_ORIGINAL_COMMAND-}"`,
    "cd / || exit 1",
    "",
    "note() {",
    `  env -i PATH="$PATH" logger -t ${GUARD_WORD} -p auth.notice -- "${account}: $1" </dev/null >/dev/null 2>&1`,
    "}",
    "",
    "refuse() {",
    `  local asked="\${request:0:80}"`,
    `  note "refused, $1: \${asked//[^A-Za-z0-9 -]/?}"`,
    `  printf "%s\\n" "${GUARD_WORD} ${version} refused $1"`,
    "  exit 1",
    "}",
    "",
  ];
}

/**
 * What the key of Full access's account runs: `check`, or `run` with the command on the input's
 * first line, which keeps it out of the process list of the machine The Office runs on.
 */
export function fullAccessGuardScript(account: string, places: ServerPlaces): string[] {
  const { folder } = placesOf(account, places);
  return [
    "#!/bin/bash -p",
    `# The Office's guard of Full access: the key of ${account} runs any command here as root,`,
    "# through this file alone. Each command ends with the connection it came by.",
    `export LC_ALL=C PATH="${places.searchPath}"`,
    ...guardFunctions(account, FULL_ACCESS_SETUP_VERSION),
    `case "$request" in`,
    "  check)",
    `    note "check"`,
    `    printf "%s\\n" "${GUARD_WORD} ${FULL_ACCESS_SETUP_VERSION} check"`,
    "    ;;",
    "  run)",
    `    note "run"`,
    `    printf "%s\\n" "${GUARD_WORD} ${FULL_ACCESS_SETUP_VERSION} started"`,
    `    env -i PATH="$PATH" sudo -n -- "${folder}/run" 2>&1`,
    `    printf "\\n%s\\n" "${GUARD_WORD} ended $?"`,
    "    ;;",
    "  *) refuse unknown-request ;;",
    "esac",
    "exit 0",
  ];
}

/** Runs the line its input begins with, as root, and ends all of it once the connection closes. */
export function fullAccessRunScript(account: string, places: ServerPlaces): string[] {
  return [
    "#!/bin/bash -p",
    `# Runs one command The Office sends to ${account}, whatever it is: with no terminal,`,
    "# nothing on its input and none of the caller's variables. It ends with the connection.",
    `export LC_ALL=C PATH="${places.searchPath}"`,
    "umask 022",
    "cd / || exit 1",
    "[[ $# == 0 ]] || exit 2",
    "# A line cut short by a lost connection has no end, and never runs.",
    "IFS= read -r -t 10 line || exit 2",
    RUNNER,
    "",
    ...LINE_IN_CONNECTION,
  ];
}

/**
 * Runs the line of Status or Logs, and ends all of it once the connection closes. For a command
 * run as root this runs as root too, or it couldn't end it.
 */
export function runScript(account: string, places: ServerPlaces): string[] {
  const { folder } = placesOf(account, places);
  return [
    "#!/bin/bash -p",
    `# Runs the command of one operation of ${account}, exactly as its file holds it: with no`,
    "# terminal, nothing on its input and none of the caller's variables. It ends with the connection.",
    `export LC_ALL=C PATH="${places.searchPath}"`,
    "umask 022",
    "cd / || exit 1",
    `[[ $# == 1 && "$1" =~ ^(${LOOKS.join("|")})$ ]] || exit 2`,
    ...readCommand(folder),
    "",
    ...LINE_IN_CONNECTION,
  ];
}

/** Reads `$line` to run, and whose name and home it runs with. */
function readCommand(folder: string): string[] {
  return [`IFS= read -r line <"${folder}/$1.command" || exit 2`, RUNNER];
}

const RUNNER = `IFS=: read -r user _ _ _ _ home _ < <(getent passwd "$EUID")`;

/** `$line` in a bash and a process group of its own; what follows says where its files go. */
const COMMAND_IN_BASH = [
  "setsid env -i \\",
  `  PATH="$PATH" HOME="\${home:-/}" USER="$user" LOGNAME="$user" SHELL=/bin/bash \\`,
  "  LANG=C.UTF-8 TERM=dumb NO_COLOR=1 PAGER=cat GIT_PAGER=cat SYSTEMD_PAGER=cat SYSTEMD_COLORS=0 \\",
  `  /bin/bash -o pipefail -c -- "$line" \\`,
];

/** Runs `$line` inside the connection, which is this script's input, and ends all of it with that. */
const LINE_IN_CONNECTION = [
  "command=",
  `end_all() { kill -s "$1" -- "-$command" 2>/dev/null; }`,
  `trap "end_all KILL; exit 129" HUP INT TERM`,
  "",
  "# Its input is the connection, kept from the command and watched below.",
  "exec 3<&0 </dev/null",
  ...COMMAND_IN_BASH,
  "  3<&- &",
  "command=$!",
  "# From here on only the command holds the output.",
  "exec >/dev/null 2>&1",
  "",
  "(",
  "  while read -r -N 1024 _; do :; done <&3",
  "  # Asked again until setsid has given the command a group of its own.",
  `  until end_all TERM; do kill -0 "$command" || exit; done`,
  "  # Two seconds to end by itself, waited for without starting a program.",
  "  read -r -t 2 _ <> <(:)",
  "  end_all KILL",
  ") &",
  "watcher=$!",
  "",
  `wait "$command"`,
  "code=$?",
  `kill "$watcher"`,
  "# What it left in the background would keep the connection open.",
  "end_all KILL",
  `exit "$code"`,
];

/**
 * Starts a change apart from the connection, and ends once it runs. As root it is a unit of its
 * own where systemd runs, so no end of a session takes it along.
 */
export function changeScript(account: string, places: ServerPlaces): string[] {
  const { folder, runs } = placesOf(account, places);
  return [
    "#!/bin/bash -p",
    `# Starts a restart, a backup or an update of ${account}, which goes on by itself: a lost`,
    "# connection never cuts one in half. Its input holds the run's id, and nothing more is read.",
    `export LC_ALL=C PATH="${places.searchPath}"`,
    "umask 022",
    "cd / || exit 1",
    `[[ $# == 1 && "$1" =~ ^(${CHANGES})$ ]] || exit 2`,
    "IFS= read -r -t 10 id || exit 2",
    `[[ "$id" =~ ^${RUN_ID}$ ]] || exit 2`,
    `at="${runs}/$1/$id"`,
    "# Asked for twice, it still runs once.",
    `[[ -e "$at.output" ]] && exit 0`,
    "exec </dev/null >/dev/null 2>&1",
    "",
    "in_a_unit() {",
    "  [[ $EUID == 0 && -d /run/systemd/system ]] &&",
    `    systemd-run --unit="the-office-$1-$id" --property=KillMode=process "${folder}/keep" "$1" "$id"`,
    "}",
    `in_a_unit "$1" || setsid "${folder}/keep" "$1" "$id" &`,
    "",
    "for ((try = 0; try < 300; try++)); do",
    `  [[ -e "$at.output" ]] && exit 0`,
    `  [[ -e "$at.busy" ]] && { rm -f -- "$at.busy"; exit ${BUSY}; }`,
    "  sleep 0.1",
    "done",
    "# It may yet start: whoever follows it sees whether it did.",
    "exit 0",
  ];
}

/** Runs a change's line whatever becomes of the connection, and keeps its output and its end. */
export function keepScript(account: string, places: ServerPlaces): string[] {
  const { folder, runs } = placesOf(account, places);
  return [
    "#!/bin/bash -p",
    `# Runs the command of a restart, a backup or an update of ${account}, exactly as its file`,
    "# holds it, one at a time, and leaves what it printed and its exit code beside each other.",
    `export LC_ALL=C PATH="${places.searchPath}"`,
    "umask 022",
    "cd / || exit 1",
    `[[ $# == 2 && "$1" =~ ^(${CHANGES})$ && "$2" =~ ^${RUN_ID}$ ]] || exit 2`,
    ...readCommand(folder),
    `at="${runs}/$1"`,
    `exec 9<"${runs}/lock" || exit 2`,
    "# Following a run holds the lock for a moment, so it is waited for a little.",
    `flock -w 3 9 || { : >"$at/$2.busy"; exit 0; }`,
    "",
    "# The newest run of each operation is kept.",
    `rm -f -- "$at"/*`,
    `exec </dev/null >"$at/$2.output" 2>&1`,
    "# Without the lock, so nothing the command leaves running holds it.",
    ...COMMAND_IN_BASH,
    "  9<&- &",
    `wait "$!"`,
    `printf "%s\\n" "$?" >"$at/$2.ending"`,
    `mv -- "$at/$2.ending" "$at/$2.exit"`,
  ];
}

/** The one file sudo lets the account run as root for an operation; it takes no argument. */
export function operationScript(
  operation: Operation,
  account: string,
  places: ServerPlaces,
): string[] {
  const program = LOOKS.some((look) => look === operation) ? "run" : "change";
  return ["#!/bin/bash -p", `exec "${placesOf(account, places).folder}/${program}" ${operation}`];
}
