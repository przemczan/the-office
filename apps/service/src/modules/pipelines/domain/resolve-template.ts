/**
 * The built-in Resolve Stage template (spec §2.3.4, "The Resolve Stage"): an Agent Stage with Merge
 * the base first on, which the conflict chain's Resolve Stages are linked to. Migration 0207 writes
 * it into `stage_templates`, and 0257 its budget.
 */
export const RESOLVE_TEMPLATE_ID = "resolve";

export const RESOLVE_TEMPLATE_NAME = "Resolve";

/** The budget of the template and of every Resolve Stage drawn after a Publish conflict. */
export const RESOLVE_TEMPLATE_BUDGET = 250_000;

/** What Resolve's Agent is told beside the merge's own section (`pipelines.resolve-brief`). */
export const RESOLVE_TEMPLATE_BRIEF =
  "Resolve the conflicts the merge of the base left in the Task's branch. Edit each conflicted file so it keeps what both sides meant, read with the Task's Plan and what the base changed, and remove every conflict marker (the <<<<<<<, ======= and >>>>>>> lines). Edit files only and don't run git: The Office commits the merge as the Stage ends. If you can't resolve a conflict, end the Stage failed and say why.";
