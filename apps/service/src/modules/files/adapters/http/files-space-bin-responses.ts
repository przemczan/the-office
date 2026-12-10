import type {
  FilesSpaceBinItem,
  FilesSpaceBinPage,
  FilesSpaceVersion,
} from "@the-office/contracts";
import type { BinPage } from "../../application/files-space-bin.js";
import type { BinItem } from "../../domain/bin-item.js";
import { authorWords } from "../../domain/author-words.js";
import { askedByResponse } from "./files-space-responses.js";

/** Something in the bin as the API answers it. */
export function toBinItemResponse(item: BinItem): FilesSpaceBinItem {
  return {
    id: item.id,
    entryId: item.entryId,
    kind: item.kind,
    name: item.name,
    wasAt: item.wasAt,
    size: item.size,
    reason: item.reason,
    by: authorWords(item.deletedBy),
    askedBy: item.deletedFor && askedByResponse(item.deletedFor),
    deletedAt: item.deletedAt.toISOString(),
    deleteForGoodAt: item.deleteForGoodAt.toISOString(),
  };
}

export function toBinPageResponse({ items, next, total }: BinPage): FilesSpaceBinPage {
  return { rows: items.map(toBinItemResponse), next, total };
}

/** One of a file's versions as its page lists it: who replaced it and when. */
export function toVersionResponse(item: BinItem): FilesSpaceVersion {
  return {
    binItemId: item.id,
    replacedAt: item.deletedAt.toISOString(),
    by: authorWords(item.deletedBy),
    size: item.size,
    deleteForGoodAt: item.deleteForGoodAt.toISOString(),
  };
}
