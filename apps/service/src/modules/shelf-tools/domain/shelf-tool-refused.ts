/** A change to a Shelf tool that breaks its rules, with every reason, in the UI's words. */
export class ShelfToolRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "ShelfToolRefused";
  }
}

export class ShelfToolNotFound extends Error {
  constructor(
    readonly toolId: string,
    message = "This tool isn't on the shelf any more.",
  ) {
    super(message);
    this.name = "ShelfToolNotFound";
  }
}
