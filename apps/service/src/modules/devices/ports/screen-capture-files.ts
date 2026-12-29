/** The Task an emulator's screenshot or recording is saved for. */
export interface CaptureOfTask {
  readonly projectId: string;
  readonly taskId: string;
}

/** The Task's screenshots folder in its worktree, where its Agent's screenshots and recordings go. */
export abstract class ScreenCaptureFiles {
  /**
   * Writes the file, over one of the same name, and answers its path from the worktree's root.
   * Throws ConnectedDeviceRefused when the folder isn't the worktree's own.
   */
  abstract save(task: CaptureOfTask, fileName: string, content: Uint8Array): Promise<string>;
}
