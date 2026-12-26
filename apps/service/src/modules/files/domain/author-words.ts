import type { FilesSpaceAuthor } from "./files-space-records.js";

/**
 * Who made a change, as a record's History names them: "the user Ann Lee", "the person in the Role
 * developer, asked by Ann Lee", "the tool Release radar", or "The Office" for the Bin period's deletes.
 */
export function authorWords(author: FilesSpaceAuthor): string {
  switch (author.kind) {
    case "user":
      return `the user ${author.user.name}`;
    case "office":
      return author.tool === undefined ? "The Office" : `the tool ${author.tool.name}`;
    case "person": {
      const person = `the person in the Role ${author.roleKey}`;
      return author.askedBy ? `${person}, asked by ${author.askedBy.name}` : person;
    }
  }
}
