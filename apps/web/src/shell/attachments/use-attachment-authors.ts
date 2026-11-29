import { useQuery } from "@tanstack/react-query";
import type { Attachment } from "@the-office/contracts";
import { roleQueries } from "../../api/people.ts";
import { useSignedInUserId } from "../use-user-name.ts";
import { authorName } from "../work/work-words.ts";

/** Who added Attachments, for the signed-in user: only their own can be removed. */
export interface AttachmentAuthors {
  /** Whether the signed-in user added it. */
  readonly isYours: (attachment: Attachment) => boolean;
  /** Who added it, in the words the viewer's caption names them. */
  readonly whoAdded: (attachment: Attachment) => string;
}

export function useAttachmentAuthors(): AttachmentAuthors {
  const roles = useQuery(roleQueries.list()).data;
  const signedInUserId = useSignedInUserId();
  return {
    isYours: ({ addedBy }) =>
      signedInUserId !== undefined &&
      addedBy.kind === "user" &&
      addedBy.user?.userId === signedInUserId,
    whoAdded: ({ addedBy }) => authorName(addedBy, roles, signedInUserId),
  };
}
