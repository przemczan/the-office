import { GUARD_WORD } from "../guard-answers.js";
import { OPERATIONS, type LookOperation, type Operation } from "../operations.js";
import { placesOf, type ServerPlaces } from "./shell-text.js";

/** The version of the setup this release writes; the guard answers its own. */
export const SETUP_VERSION = 1;

/** The operations the guard starts inside the connection. */
const LOOKS: readonly LookOperation[] = ["status", "logs"];

/**
 * What the account's key runs, whatever is asked over ssh. `-p` keeps bash from reading functions
 * and start-up files out of the environment.
 */
export function guardScript(account: string, places: ServerPlaces): string[] {
  const { folder } = placesOf(account, places);
  return [
    "#!/bin/bash -p",
    `# The Office's guard: the only thing the key of ${account} can run here, whatever is asked.`,
    "# It answers which commands are set up, and runs one only when it is still the one asked for.",
    `export LC_ALL=C PATH="${places.searchPath}"`,
    `folder="${folder}"`,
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
    `  printf "%s\\n" "${GUARD_WORD} ${SETUP_VERSION} refused $1"`,
    "  exit 1",
    "}",
    "",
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
    "run() {",
    "  local operation=$1 asked=$2 fingerprint run_as sudo=()",
    `  fingerprint=$(fingerprint_of "$operation") || refuse no-command`,
    `  [[ "$fingerprint" == "$asked" ]] || refuse other-command`,
    `  IFS= read -r run_as <"$folder/$operation.run-as"`,
    `  [[ "$run_as" == root ]] && sudo=(sudo -n --)`,
    `  note "$operation"`,
    `  printf "%s\\n" "${GUARD_WORD} ${SETUP_VERSION} started"`,
    `  env -i PATH="$PATH" "\${sudo[@]}" "$folder/$operation" 2>&1`,
    `  printf "\\n%s\\n" "${GUARD_WORD} ended $?"`,
    "  exit 0",
    "}",
    "",
    `look="^(${LOOKS.join("|")}) ([0-9a-f]{64})$"`,
    `if [[ "$request" == check ]]; then`,
    "  check",
    `elif [[ "$request" =~ $look ]]; then`,
    `  run "\${BASH_REMATCH[1]}" "\${BASH_REMATCH[2]}"`,
    "fi",
    "refuse unknown-request",
  ];
}

/**
 * Runs one operation's line, and ends all of it once the connection closes. For a command run as
 * root this runs as root too, or it couldn't end it.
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
    `[[ $# == 1 && "$1" =~ ^(${OPERATIONS.join("|")})$ ]] || exit 2`,
    `IFS= read -r line <"${folder}/$1.command" || exit 2`,
    `IFS=: read -r user _ _ _ _ home _ < <(getent passwd "$EUID")`,
    "",
    "command=",
    `end_all() { kill -s "$1" -- "-$command" 2>/dev/null; }`,
    `trap "end_all KILL; exit 129" HUP INT TERM`,
    "",
    "# Its input is the connection, kept from the command and watched below.",
    "exec 3<&0 </dev/null",
    "setsid env -i \\",
    `  PATH="$PATH" HOME="\${home:-/}" USER="$user" LOGNAME="$user" SHELL=/bin/bash \\`,
    "  LANG=C.UTF-8 TERM=dumb NO_COLOR=1 PAGER=cat GIT_PAGER=cat SYSTEMD_PAGER=cat SYSTEMD_COLORS=0 \\",
    `  /bin/bash -o pipefail -c -- "$line" 3<&- &`,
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
}

/** The one file sudo lets the account run as root for an operation; it takes no argument. */
export function operationScript(
  operation: Operation,
  account: string,
  places: ServerPlaces,
): string[] {
  return ["#!/bin/bash -p", `exec "${placesOf(account, places).folder}/run" ${operation}`];
}
