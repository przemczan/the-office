import type { OfficeTool, OfficeToolCall, OfficeToolUser } from "./office-tool.js";

/**
 * What the ruling step makes of a call of an Office tool (spec 5.4.1 › One ruling step): it runs
 * now, with the user who allowed it when it was held for approval; it waits on approval or is
 * refused, in the words the Agent reads instead of the tool's answer; it is answered without
 * running, as a drafted Proposal is; or its tool is ruled Never, so the Agent is told no such tool
 * exists.
 */
export type OfficeToolRuled =
  | {
      readonly kind: "run";
      readonly allowedBy?: OfficeToolUser;
      /** The Consultant, by their Role's key, whose Allow once let the call run. */
      readonly allowedByConsultant?: string;
      /** What the call was ruled on, when its tool says (`OfficeToolApproval.boundTo`). */
      readonly ruledOn?: string;
      /** The Shelf tool that started the Thread, or the one that called this Consultation; for the registry alone. */
      readonly startedByTool?: {
        readonly toolId: string;
        readonly questionId: string;
        readonly name: string;
        readonly version: number;
      };
    }
  | { readonly kind: "hold"; readonly words: string }
  | { readonly kind: "answered"; readonly words: string }
  | { readonly kind: "never" };

/**
 * The one ruling step every Office tool call passes, whatever its engine: the registry asks it
 * before it runs a tool, so no adapter can run one unruled. The module keeping Threads fills it
 * from the session's person and place, the way `ApprovalHold` is filled.
 */
export interface OfficeToolRuling {
  rule(
    call: OfficeToolCall,
    tool: Pick<OfficeTool, "name" | "description" | "authority">,
    input: unknown,
  ): Promise<OfficeToolRuled>;
}
