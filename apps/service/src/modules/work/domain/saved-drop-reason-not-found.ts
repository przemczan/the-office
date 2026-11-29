export class SavedDropReasonNotFound extends Error {
  constructor(readonly savedDropReasonId: string) {
    super(`There is no Saved Drop reason "${savedDropReasonId}".`);
    this.name = "SavedDropReasonNotFound";
  }
}
