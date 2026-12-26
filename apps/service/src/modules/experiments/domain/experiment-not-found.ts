/** No Experiment has this id: it may have been removed. */
export class ExperimentNotFound extends Error {
  constructor(readonly experimentId: string) {
    super(`There is no Experiment "${experimentId}": it may have been removed.`);
    this.name = "ExperimentNotFound";
  }
}
