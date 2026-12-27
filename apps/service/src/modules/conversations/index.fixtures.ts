// Other modules' tests reach Conversations here; the build leaves them out.
// So a Test Project check reads the Brief a Thread's next session would start on.
export { Briefs } from "./application/briefs.js";
export { ThreadRepository } from "./ports/thread-repository.js";
// Who did what in Conversations' records, as the test apps sign every request in.
export { ANN_LEE, BEN_ITO } from "./domain/user.fixtures.js";
// So other modules' tests tell what happens in a Thread.
export { aDecision } from "./domain/decision.fixtures.js";
export { aThread, aUserMessage } from "./domain/thread.fixtures.js";
// So the whole app's tools are held to what a Thread a tool started allows.
export { isAllowedInToolThread, isAlwaysAskedInToolThread } from "./domain/tool-thread-limits.js";
// So a tool ruled by its own record's permissions too is tested behind the real ruling step.
export {
  answeredApproval,
  officeToolRulingsOver,
} from "./application/office-tool-rulings.fixtures.js";
