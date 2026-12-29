import { randomUUID } from "node:crypto";
import { mkdir, open, readlink, realpath, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Injectable } from "@nestjs/common";
import { TaskWorktrees } from "../../../projects/index.js";
import { ConnectedDeviceRefused } from "../../domain/connected-device-refused.js";
import { ScreenCaptureFiles, type CaptureOfTask } from "../../ports/screen-capture-files.js";

/**
 * Projects says where the Task's worktree and its screenshots folder are. What works in the worktree
 * could put a symbolic link in the folder's place, which the service would follow out of it, so each
 * folder is checked by its real path and the file by where it was opened.
 */
@Injectable()
export class WorktreeScreenCaptureFiles extends ScreenCaptureFiles {
  constructor(private readonly worktrees: TaskWorktrees) {
    super();
  }

  async save(
    { projectId, taskId }: CaptureOfTask,
    fileName: string,
    content: Uint8Array,
  ): Promise<string> {
    const { path, screenshotsFolder } = await this.worktrees.find(projectId, taskId);
    const folder = await ownFolder(path, screenshotsFolder);
    // Renamed into place, which replaces a link of that name rather than following it.
    const written = join(folder, `.${randomUUID()}.part`);
    const file = await open(written, "wx");
    try {
      if ((await readlink(`/proc/self/fd/${file.fd}`)) !== written) throw notItsOwn();
      await file.writeFile(content);
      await file.close();
      await rename(written, join(folder, fileName));
    } catch (error) {
      await file.close().catch(() => undefined);
      await rm(written, { force: true });
      throw error;
    }
    return `${screenshotsFolder}/${fileName}`;
  }
}

/** The folder's real path, each part made when it is missing; refused when one leads elsewhere. */
async function ownFolder(worktree: string, folder: string): Promise<string> {
  let reached = await realpath(worktree).catch(() => {
    throw new ConnectedDeviceRefused(["The Task's worktree isn't on this computer now."]);
  });
  for (const part of folder.split("/")) {
    reached = join(reached, part);
    await mkdir(reached).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
    if ((await realpath(reached).catch(() => undefined)) !== reached) throw notItsOwn();
  }
  return reached;
}

function notItsOwn(): ConnectedDeviceRefused {
  return new ConnectedDeviceRefused([
    "The screenshots folder is a symbolic link, which The Office never follows. Remove it, then try again.",
  ]);
}
