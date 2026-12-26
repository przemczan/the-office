/** The Experiment has no try with this number. */
export class TryNotFound extends Error {
  constructor(readonly number: number) {
    super(`The Experiment has no try ${number}.`);
    this.name = "TryNotFound";
  }
}
