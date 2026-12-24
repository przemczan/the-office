import type { HostKey } from "../../../office-identity/index.domain.js";
import { ACCOUNT_COMMENT, placesOf, quoted, type ServerPlaces } from "./shell-text.js";

const KEY_TYPE = /^[a-z0-9@.-]+$/;
const KEY = /^[A-Za-z0-9+/]+={0,3}$/;

/** Sets `$bang`, which `quoted` writes an exclamation mark by. */
export const BANG_LINES = [
  "# Stands for an exclamation mark, which some shells would replace as this is pasted.",
  `bang=$(printf '\\041')`,
];

export const FILE_FUNCTIONS = [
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

export function writeScript(name: string, lines: readonly string[]): string[] {
  return [
    `  write_file "$folder.new/${name}" 755 \\`,
    ...lines.map((line, at) => `    ${quoted(line)}${at === lines.length - 1 ? "" : " \\"}`),
  ];
}

/** `files` are those of the account's folder it may run as root. */
export function sudoersFunction(
  files: readonly string[],
  account: string,
  places: ServerPlaces,
): string[] {
  if (files.length === 0) {
    return ["write_sudoers() {", "  : # No command runs as root.", "}", ""];
  }
  const { folder } = placesOf(account, places);
  const rules = files.map((file) => `${account} ALL=(root) NOPASSWD: ${folder}/${file} ""`);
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

export function accountFunctions(
  { account, publicKey }: { readonly account: string; readonly publicKey: HostKey },
  places: ServerPlaces,
): string[] {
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

/** They only read the ssh server's settings, and say what the user is to change there. */
export const SSH_SERVER_FUNCTIONS = [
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

/** What one block's `set_up` does, beside what every block's does. */
interface SettingUp {
  readonly programs: readonly string[];
  /** The functions that write all of it beside its place, in order. */
  readonly writes: readonly string[];
  /** A file of the account's folder that sudo must let it run; undefined for none. */
  readonly fileAsRoot: string | undefined;
  /** The last line it prints, read by bash in double quotes. */
  readonly done: string;
}

export function setUpFunction({ programs, writes, fileAsRoot, done }: SettingUp): string[] {
  const adviseOnSudo =
    fileAsRoot === undefined
      ? []
      : [
          `  sudo -n -l -U "$account" "$folder/${fileAsRoot}" >/dev/null 2>&1 ||`,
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
    ...writes.map((write) => `  ${write}`),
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
    `  printf '%s\\n' "${done}"`,
    "}",
    "",
  ];
}
