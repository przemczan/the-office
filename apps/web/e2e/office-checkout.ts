// The Office's own checkout as the end-to-end service sees it: a clone of a local bare upstream
// that has moved ahead by two commits, so Settings › Updates finds an update. Nothing installs it:
// the tests cancel every update they schedule. It carries a stand-in Office device helper where a
// build puts the real one, kept out of git as a build's is, and this worktree's fonts and
// example tools, which the service gives the Tool shelf.
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Where the service takes the helper from (`npm run build:device-helper` writes it there). */
const DEVICE_HELPER_FOLDER = "tools/device-helper/dist";

/** Where the service takes the fonts of a tool's page and the example tools from. */
const TOOL_SHELF_FOLDERS = ["design-system/assets/fonts", "apps/service/shelf-tool-examples"];

/** The subjects of the commits the checkout is behind, oldest first. */
export const NEWER_SUBJECTS = ["Add the launcher", "Add Settings › Updates"] as const;

/** Makes the checkout in `folder` and gives its path. */
export function createOfficeCheckout(folder: string): string {
  const upstream = path.join(folder, "upstream.git");
  const checkout = path.join(folder, "checkout");
  const other = path.join(folder, "other");
  mkdirSync(folder, { recursive: true });
  git(folder, "init", "--quiet", "--bare", "--initial-branch=main", upstream);
  git(folder, "clone", "--quiet", upstream, checkout);
  commit(checkout, "The version running");
  git(checkout, "push", "--quiet", "--set-upstream", "origin", "main");
  git(folder, "clone", "--quiet", upstream, other);
  for (const subject of NEWER_SUBJECTS) commit(other, subject);
  git(other, "push", "--quiet");
  addStandInDeviceHelper(checkout);
  for (const shelfFolder of TOOL_SHELF_FOLDERS) linkFolder(checkout, shelfFolder);
  return checkout;
}

/**
 * The helper's files as a build lays them out, executables that never run: the e2e service's
 * `ScriptedContainerRuntime` and `ScriptedAdb` answer for it. So the run needs no Go toolchain,
 * without which `npm run build` skips the real helper.
 */
function addStandInDeviceHelper(checkout: string): void {
  const folder = path.join(checkout, DEVICE_HELPER_FOLDER);
  mkdirSync(folder, { recursive: true });
  for (const architecture of ["x86_64", "aarch64"]) {
    writeFileSync(path.join(folder, `office-device-helper-${architecture}`), "stand-in\n");
  }
  writeFileSync(path.join(folder, "version"), "e2e");
  keepOutOfGit(checkout, DEVICE_HELPER_FOLDER);
}

function linkFolder(checkout: string, folder: string): void {
  const link = path.join(checkout, folder);
  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync(path.resolve(import.meta.dirname, "../../..", folder), link);
  keepOutOfGit(checkout, folder);
}

/** Without a slash at its end, so it holds for a link to a folder too. */
function keepOutOfGit(checkout: string, folder: string): void {
  appendFileSync(path.join(checkout, ".git", "info", "exclude"), `/${folder}\n`);
}

function commit(repository: string, subject: string): void {
  writeFileSync(path.join(repository, "version.txt"), `${subject}\n`);
  git(repository, "add", "version.txt");
  git(repository, "commit", "--quiet", "-m", subject);
}

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
    cwd,
    stdio: "pipe",
  });
}
