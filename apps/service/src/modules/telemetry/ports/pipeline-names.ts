/** The Pipelines there are, office-wide and each Project's own; the composition root binds it. */
export abstract class PipelineNames {
  abstract every(): Promise<readonly { readonly id: string; readonly name: string }[]>;
}
