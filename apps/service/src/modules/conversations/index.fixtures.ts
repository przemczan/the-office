// Other modules' tests reach Conversations here; the build leaves them out.
// So a Test Project check reads the Brief a Thread's next session would start on.
export { Briefs } from "./application/briefs.js";
export { ThreadRepository } from "./ports/thread-repository.js";
// Who did what in Conversations' records, as the test apps sign every request in.
export { ANN_LEE, BEN_ITO } from "./domain/user.fixtures.js";
// So a tool ruled by its own record's permissions too is tested behind the real ruling step.
export {
  answeredApproval,
  officeToolRulingsOver,
} from "./application/office-tool-rulings.fixtures.js";
