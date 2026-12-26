import type { ShelfToolAuthor } from "./shelf-tool.js";

/** Who did it, worded as a record words it after "by": "the person in the Role cto, asked by Ann". */
export function authorWords(author: ShelfToolAuthor): string {
  if (author.kind === "user") return author.user.name;
  const person = `the person in the Role ${author.roleKey}`;
  return author.askedBy ? `${person}, asked by ${author.askedBy.name}` : person;
}
