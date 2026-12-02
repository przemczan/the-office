import { appendFile, mkdir, stat } from "node:fs/promises";
import { dirname } from "node:path";
import type { OutputMask } from "../domain/output-mask.js";

/**
 * Appends one line of The Office's own to a log its commands write to as they run, masked, apart
 * from what the command before it printed.
 */
export async function noteInLiveLog(file: string, line: string, mask: OutputMask): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const written = await stat(file).catch(() => undefined);
  const apart = written !== undefined && written.size > 0 ? "\n" : "";
  await appendFile(file, `${apart}[The Office] ${mask.mask(line)}\n`);
}
