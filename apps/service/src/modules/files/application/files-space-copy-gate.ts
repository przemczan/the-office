import { Injectable } from "@nestjs/common";
import { FilesSpaceBeingCopied } from "../domain/files-space-refused.js";

/** A Files space being copied: its name for the refusal's words, and the files copied of the whole. */
interface Copying {
  readonly filesSpaceName: string;
  filesDone: number;
  filesTotal: number;
}

/**
 * Whether a Files space is read-only while it is copied to its new storage (spec §2.17, "The
 * copy"), which the write gate asks before every write. A copy begins once the writes already under
 * way have finished, so none lands in the old place behind the copy's back. Held in the process,
 * as the copy runs in it: a restart ends every copy.
 */
@Injectable()
export class FilesSpaceCopyGate {
  private readonly copying = new Map<string, Copying>();
  private readonly writesUnderWay = new Map<string, number>();
  private readonly writesFinished = new Map<string, () => void>();

  /** Whether the Files space is being copied now. */
  isCopying(filesSpaceId: string): boolean {
    return this.copying.has(filesSpaceId);
  }

  /** Refuses with the spec's words while the Files space is being copied. */
  refuseWhileCopying(filesSpaceId: string): void {
    const copying = this.copying.get(filesSpaceId);
    if (copying !== undefined) {
      throw new FilesSpaceBeingCopied(
        copying.filesSpaceName,
        copying.filesDone,
        copying.filesTotal,
      );
    }
  }

  /**
   * Runs a write on these Files spaces, refused while any of them is being copied; counted as under
   * way until it ends, so a copy waits for it.
   */
  async writing<Result>(
    filesSpaceIds: readonly string[],
    work: () => Promise<Result>,
  ): Promise<Result> {
    const ids = [...new Set(filesSpaceIds)];
    for (const id of ids) this.refuseWhileCopying(id);
    for (const id of ids) this.writesUnderWay.set(id, (this.writesUnderWay.get(id) ?? 0) + 1);
    try {
      return await work();
    } finally {
      for (const id of ids) this.writeEnded(id);
    }
  }

  /**
   * Makes the Files space read-only, then waits for the writes under way on it to finish. Refused
   * when it is being copied already.
   */
  async beginCopy(filesSpaceId: string, filesSpaceName: string, filesTotal: number): Promise<void> {
    this.refuseWhileCopying(filesSpaceId);
    this.copying.set(filesSpaceId, { filesSpaceName, filesDone: 0, filesTotal });
    if ((this.writesUnderWay.get(filesSpaceId) ?? 0) === 0) return;
    await new Promise<void>((resolve) => this.writesFinished.set(filesSpaceId, resolve));
  }

  /** The files copied of the whole, which the refusal names. */
  progressed(filesSpaceId: string, filesDone: number, filesTotal: number): void {
    const copying = this.copying.get(filesSpaceId);
    if (copying === undefined) return;
    copying.filesDone = filesDone;
    copying.filesTotal = filesTotal;
  }

  /** The copy ended, however: the Files space is writable again. */
  endCopy(filesSpaceId: string): void {
    this.copying.delete(filesSpaceId);
  }

  private writeEnded(filesSpaceId: string): void {
    const left = (this.writesUnderWay.get(filesSpaceId) ?? 1) - 1;
    if (left > 0) {
      this.writesUnderWay.set(filesSpaceId, left);
      return;
    }
    this.writesUnderWay.delete(filesSpaceId);
    const finished = this.writesFinished.get(filesSpaceId);
    this.writesFinished.delete(filesSpaceId);
    finished?.();
  }
}
