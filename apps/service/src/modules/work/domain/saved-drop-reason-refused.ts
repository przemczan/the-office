/** A Saved Drop reason that breaks the rules, with every reason, in the UI's words. */
export class SavedDropReasonRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "SavedDropReasonRefused";
  }
}
