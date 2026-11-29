import { execFile } from "node:child_process";
import { win32 } from "node:path";
import type { UserEnvironment } from "./operating-system.js";

type Kind = "file" | "folder";

/** Full control, which a folder's entry hands down to the files and folders it holds. */
const OWNER_ACCESS: Readonly<Record<Kind, string>> = { file: "(F)", folder: "(OI)(CI)(F)" };

/**
 * Leaves the path's access list one entry, full control for the user The Office runs as, none
 * inherited, so neither SYSTEM nor Administrators keep theirs (spec §6, "Owner-only files"). A
 * folder already that way is left as it is, as setting its list again walks all it holds.
 */
export async function restrictToWindowsOwner(
  variables: UserEnvironment["variables"],
  path: string,
  kind: Kind,
): Promise<void> {
  const user = windowsUser(variables);
  if (
    kind === "folder" &&
    isOwnerOnlyAccessList(await icacls(variables, [path]), path, user, kind)
  ) {
    return;
  }
  await icacls(variables, [path, "/inheritance:r", "/grant:r", `${user}:${OWNER_ACCESS[kind]}`]);
}

/**
 * Whether icacls' listing of `path` holds exactly the user's full control and nothing inherited.
 * The flags are icacls' own, the same in every language; a user name it prints in another code page
 * reads as a mismatch, which only restricts again.
 */
export function isOwnerOnlyAccessList(
  listing: string,
  path: string,
  user: string,
  kind: Kind,
): boolean {
  // Each entry is "<principal>:<flags>", the first on the line that starts with the path.
  const entries = listing
    .replace(path, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.includes(":("));
  return (
    entries.length === 1 &&
    entries[0]?.toUpperCase() === `${user}:${OWNER_ACCESS[kind]}`.toUpperCase()
  );
}

/** The user as icacls names an account: `DOMAIN\name`, or the bare name without a domain. */
export function windowsUser(variables: UserEnvironment["variables"]): string {
  const name = variables["USERNAME"] ?? "";
  return variables["USERDOMAIN"] ? `${variables["USERDOMAIN"]}\\${name}` : name;
}

/** icacls by its full path, as a program on PATH could stand in for it; its listing. */
function icacls(variables: UserEnvironment["variables"], args: readonly string[]): Promise<string> {
  const file = win32.join(variables["SystemRoot"] || "C:\\Windows", "System32", "icacls.exe");
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true }, (error, stdout, stderr) =>
      error
        ? reject(
            new Error(`icacls could not restrict ${args[0] ?? ""}: ${stderr.trim()}`, {
              cause: error,
            }),
          )
        : resolve(stdout),
    );
  });
}
