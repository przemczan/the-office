/**
 * A user as a record keeps them: their id and their name as it was then, so the record reads the
 * same after a rename or the user's removal.
 */
export interface UserRef {
  readonly userId: string;
  readonly name: string;
}

/**
 * Who captured, created or attached something: a user, or a person by the Role they fill. `user` is
 * null on a record from before users existed, until the first user claims it.
 */
export type Author =
  | {
      readonly kind: "user";
      readonly user: UserRef | null;
      /** The person, by their Role's key, who proposed what the user applied. */
      readonly proposedBy?: string;
    }
  | {
      readonly kind: "person";
      readonly roleKey: string;
      /** The user who asked for what the person did: the one whose message their Thread answered. */
      readonly askedBy?: UserRef;
      /** The user who allowed the held call the person made, where it was held for approval. */
      readonly allowedBy?: UserRef;
      /** The Shelf tool whose question they did it after, in the Thread it started or one called from it. */
      readonly afterTool?: ToolRef;
    };

/** A Shelf tool as a record keeps it: its id, with its name and version as they were then. */
export interface ToolRef {
  readonly toolId: string;
  readonly name: string;
  readonly version: number;
}

/**
 * A Shelf tool that created or changed a record, or started a Task (spec 2.19, "Creating Ideas and
 * Tasks"; 2.19.1, "Changing work", "Starting work"), and who had it open:
 * null for one that ran in the background.
 */
export interface ToolCreator {
  readonly kind: "tool";
  readonly tool: ToolRef;
  readonly openedBy: UserRef | null;
}

/** Who or what created or changed a record: an Author, or a tool. */
export type Creator = Author | ToolCreator;

/** The user behind an Author: the user themselves, or the one who asked the person; undefined if none. */
export function userBehind(author: Author): UserRef | undefined {
  if (author.kind === "user") return author.user ?? undefined;
  return author.allowedBy ?? author.askedBy;
}

/** The user as the Author of what they did. */
export function byTheUser(user: UserRef): Author {
  return { kind: "user", user };
}

/** The person, by their Role, with the users behind what they did, as the Author of it. */
export function byThePerson(person: {
  readonly roleKey: string;
  readonly askedBy?: UserRef;
  readonly allowedBy?: UserRef;
}): Author {
  const { roleKey, askedBy, allowedBy } = person;
  return {
    kind: "person",
    roleKey,
    ...(askedBy && { askedBy: { userId: askedBy.userId, name: askedBy.name } }),
    ...(allowedBy && { allowedBy: { userId: allowedBy.userId, name: allowedBy.name } }),
  };
}

/**
 * The Author as a record names them: "the user Ann Lee", or "the user" before users existed, with
 * the person who proposed what the user applied.
 */
export function authorWords(author: Author): string {
  if (author.kind === "person") {
    const person = personWords(author.roleKey);
    return author.askedBy ? `${person}, asked by ${author.askedBy.name}` : person;
  }
  const user = author.user ? `the user ${author.user.name}` : "the user";
  return author.proposedBy ? `${user}, proposed by ${personWords(author.proposedBy)}` : user;
}

/**
 * Who or what created a record, as the record names them: an Author's words, or "the tool Release
 * radar (version 7), opened by Ann Lee".
 */
export function creatorWords(creator: Creator): string {
  if (creator.kind !== "tool") return authorWords(creator);
  const { tool, openedBy } = creator;
  const openedWords = openedBy ? `opened by ${openedBy.name}` : "in the background";
  return `the tool ${tool.name} (version ${tool.version}), ${openedWords}`;
}

function personWords(roleKey: string): string {
  return `the person in the Role ${roleKey}`;
}

/** Who took a Task or an Initiative into the Archive: a user, or The Office's daily run. */
export type ArchivedBy = Author | { readonly kind: "office" };

/** The daily run, archiving what has been Done or Dropped for the Archive period. */
export const BY_THE_DAILY_RUN: ArchivedBy = { kind: "office" };

export function archivedByWords(by: ArchivedBy): string {
  return by.kind === "office" ? "The Office" : authorWords(by);
}
