/** Any control, format or line-ending character: none may reach a script. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
const RUNS_OF_UNPRINTABLE = /[\p{Cc}\p{Cf}\u2028\u2029\s]+/gu;
const NAME_LIMIT = 80;

/**
 * One line of text as one word of bash, read back exactly. A shell the block is pasted into may
 * replace `!word` with an earlier command, in quotes or not, so such a `!` comes from `$bang`,
 * which the scripts set.
 */
export function quoted(text: string): string {
  if (UNPRINTABLE.test(text))
    throw new Error("A line of the setup holds an unprintable character.");
  return `'${text.replaceAll("'", `'\\''`).replaceAll(/!(?![ =])/g, `'"$bang"'`)}'`;
}

/** A name for a comment: one short line that can't end it, nor be read as an earlier command. */
export function nameInComment(name: string): string {
  return name.replaceAll(RUNS_OF_UNPRINTABLE, " ").replaceAll("!", "").trim().slice(0, NAME_LIMIT);
}

const NO_BASH =
  "This Server lacks bash. Install the package bash, then paste this again. Nothing was changed.";
const NO_WAY_TO_ROOT =
  'This must run as root, and this Server has no sudo. Sign in as root ("su -" does it where root has a password), then paste this again. Nothing was changed.';

/**
 * One block to paste, run whole by bash as root: at once when root pastes it, else through sudo.
 * Any POSIX shell reads its first lines, as root's may not be bash, and expands nothing after them.
 */
export function pasteableBlock(delimiter: string, lines: readonly string[]): string {
  if (lines.some((line) => line === delimiter || line.includes("\n"))) {
    throw new Error(`A line of the block would end it before ${delimiter}.`);
  }
  return [
    `if [ -z "$(command -v bash)" ]; then echo '${NO_BASH}' >&2; false`,
    `elif [ "$(id -u)" = 0 ]; then bash`,
    "elif command -v sudo >/dev/null; then sudo bash",
    `else echo '${NO_WAY_TO_ROOT}' >&2; false`,
    `fi <<'${delimiter}'`,
    ...lines,
    delimiter,
  ].join("\n");
}

/** Where The Office's files go on a Server, and where its scripts find programs. */
export interface ServerPlaces {
  readonly homes: string;
  readonly programs: string;
  /** Where each account's folder of its changes' outputs and endings is. */
  readonly runs: string;
  readonly sudoersFile: string;
  readonly sudoersFolder: string;
  readonly searchPath: string;
}

export const SERVER_PLACES: ServerPlaces = {
  homes: "/home",
  programs: "/usr/local/lib/the-office",
  // Never /var/lib/the-office: there an install of The Office keeps its data, and owns the folder.
  runs: "/var/lib/the-office-guard",
  sudoersFile: "/etc/sudoers",
  sudoersFolder: "/etc/sudoers.d",
  searchPath: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin",
};

const ACCOUNT = /^office-[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** What Linux takes as a user's name. */
const ACCOUNT_LIMIT = 32;

/** The account's own places; refuses a name that isn't one The Office gives. */
export function placesOf(account: string, places: ServerPlaces) {
  if (!ACCOUNT.test(account) || account.length > ACCOUNT_LIMIT) {
    throw new Error(`"${account}" is no account of The Office's on a Server.`);
  }
  return {
    home: `${places.homes}/${account}`,
    folder: `${places.programs}/${account}`,
    runs: `${places.runs}/${account}`,
    sudoers: `${places.sudoersFolder}/${account}`,
  };
}

/** What the account's entry says of itself, so another's account of that name is left alone. */
export const ACCOUNT_COMMENT = "The Office Installed app";

/** How each package manager installs sudo, whose package holds visudo too. */
const SUDO_INSTALLS = [
  ["apt-get", "apt-get update && apt-get install -y sudo"],
  ["zypper", "zypper --non-interactive install sudo"],
  ["dnf", "dnf install -y sudo"],
  ["yum", "yum install -y sudo"],
  ["pacman", "pacman -S --noconfirm sudo"],
  ["apk", "apk add sudo"],
] as const;

const SUDO_INSTALL_FUNCTION = [
  "# Only says how to install sudo here; it installs nothing.",
  "how_to_install_sudo() {",
  ...SUDO_INSTALLS.flatMap(([manager, install], at) => [
    `  ${at === 0 ? "if" : "elif"} command -v ${manager} >/dev/null; then`,
    `    echo 'To install sudo, run as root: ${install}'`,
  ]),
  "  else",
  `    echo 'Install the package sudo with the package manager of this Server.'`,
  "  fi",
  "}",
  "",
];

/**
 * The lines both scripts begin with: their fixed places, and how they stop before any change.
 * `stop_unless_ours` answers whether the account exists, in `$entry`.
 */
export function openingLines(account: string, places: ServerPlaces): string[] {
  const { home, folder, sudoers } = placesOf(account, places);
  return [
    `account=${quoted(account)}`,
    `home=${quoted(home)}`,
    `folder=${quoted(folder)}`,
    `sudoers=${quoted(sudoers)}`,
    `PATH=${quoted(places.searchPath)}`,
    "export PATH LC_ALL=C",
    "",
    "stop() {",
    `  printf '%s\\n' "$@" 'Nothing was changed.' >&2`,
    "  exit 1",
    "}",
    "",
    ...SUDO_INSTALL_FUNCTION,
    "stop_without() {",
    "  local program lacking missing=()",
    `  [[ $(id -u) == 0 ]] || stop 'This must run as root.'`,
    `  [[ $(uname -s) == Linux ]] || stop 'This Server does not run Linux.'`,
    `  for program in "$@"; do`,
    `    command -v "$program" >/dev/null || missing+=("$program")`,
    "  done",
    "  ((${#missing[@]} > 0)) || return 0",
    `  lacking="This Server lacks \${missing[*]}. Install what is missing, then run this again."`,
    `  if [[ \${missing[*]} == *sudo* ]]; then stop "$lacking" "$(how_to_install_sudo)"; fi`,
    `  stop "$lacking"`,
    "}",
    "",
    "stop_unless_ours() {",
    "  local user_id comment user_home",
    `  entry=$(getent passwd "$account" || :)`,
    `  [[ -n $entry ]] || return 0`,
    `  IFS=: read -r _ _ user_id _ comment user_home _ <<<"$entry"`,
    `  [[ $user_id != 0 && $comment == ${quoted(ACCOUNT_COMMENT)} && $user_home == "$home" ]] ||`,
    `    stop "This Server has an account $account that The Office did not make."`,
    "}",
    "",
  ];
}

/** Sets `$runs`, for the blocks of an account whose changes leave files there. */
export function runsLine(account: string, places: ServerPlaces): string {
  return `runs=${quoted(placesOf(account, places).runs)}`;
}
