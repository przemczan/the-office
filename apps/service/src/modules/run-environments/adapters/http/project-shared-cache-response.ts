import type { ProjectSharedCache } from "@the-office/contracts";
import type { ProjectSharedCacheState } from "../../application/shared-cache-fills.js";

export function toProjectSharedCacheResponse({
  setting,
  contents,
  fill,
  lastFailure,
}: ProjectSharedCacheState): ProjectSharedCache {
  return {
    setting: {
      commandKey: setting.commandKey,
      commandsBefore: [...setting.commandsBefore],
      files: [...setting.files],
    },
    contents:
      contents === undefined
        ? null
        : {
            filledAt: contents.filledAt.toISOString(),
            commit: contents.commit,
            sizeBytes: contents.sizeBytes,
            volumes: [...contents.volumes],
          },
    fill:
      fill.state === "running"
        ? { state: "running", startedAt: fill.startedAt.toISOString() }
        : { state: fill.state },
    lastFailure:
      lastFailure === undefined
        ? null
        : {
            failedAt: lastFailure.failedAt.toISOString(),
            because: lastFailure.because,
            output: lastFailure.output,
          },
  };
}
