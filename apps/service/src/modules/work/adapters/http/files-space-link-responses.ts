import type { FilesSpaceLinkState as FilesSpaceLinkStateResponse } from "@the-office/contracts";
import type { FilesSpaceLinkState } from "../../domain/files-space-links.js";

/** What a link shows, as the contract carries it (spec §2.17, "What a link shows"). */
export function toFilesSpaceLinkStateResponse(
  state: FilesSpaceLinkState,
): FilesSpaceLinkStateResponse {
  switch (state.state) {
    case "there": {
      const { entry } = state;
      return {
        state: "there",
        filesSpaceName: state.filesSpaceName,
        entry: {
          id: entry.entryId,
          filesSpaceId: entry.filesSpaceId,
          name: entry.name,
          path: entry.path,
          kind: entry.kind,
          size: entry.size,
          modifiedAt: entry.modifiedAt?.toISOString() ?? null,
          changeTag: entry.changeTag,
          mediaType: entry.mediaType,
          text: entry.text,
          nameProblems: entry.nameProblems as FilesSpaceLinkEntryResponse["nameProblems"],
          itemCount: entry.itemCount,
        },
      };
    }
    case "in-bin":
      return {
        state: "in-bin",
        filesSpaceName: state.filesSpaceName,
        kind: state.kind,
        name: state.name,
        wasAt: state.wasAt,
        deleteForGoodAt: state.deleteForGoodAt.toISOString(),
      };
    case "deleted":
    case "gone":
      return { state: state.state, name: state.name };
    case "files-space-removed":
      return { state: "files-space-removed" };
    case "unreachable":
      return {
        state: "unreachable",
        filesSpaceName: state.filesSpaceName,
        unreachable: {
          error: state.unreachable.error,
          since: state.unreachable.since.toISOString(),
        },
      };
  }
}

type FilesSpaceLinkEntryResponse = Extract<
  FilesSpaceLinkStateResponse,
  { readonly state: "there" }
>["entry"];
