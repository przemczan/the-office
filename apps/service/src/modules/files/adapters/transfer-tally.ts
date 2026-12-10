import type { OnTransferProgress } from "../ports/files-space-storage.js";

/**
 * How far a storage adapter's copy has gone, its totals counted first, reported as each file is
 * done.
 */
export class TransferTally {
  private readonly done = { files: 0, bytes: 0 };

  constructor(
    readonly total: { readonly files: number; readonly bytes: number },
    private readonly onProgress: OnTransferProgress | undefined,
  ) {}

  fileDone(bytes: number): void {
    this.done.files += 1;
    this.done.bytes += bytes;
    this.report();
  }

  /** Reports the copy whole, also when it held no file. */
  finish(): void {
    this.done.files = this.total.files;
    this.done.bytes = this.total.bytes;
    this.report();
  }

  private report(): void {
    this.onProgress?.({
      files: { done: this.done.files, total: this.total.files },
      bytes: { done: this.done.bytes, total: this.total.bytes },
    });
  }
}
