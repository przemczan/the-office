import type { OfficeAction } from "@the-office/contracts";
import type { z } from "zod";
import type {
  OfficeTool,
  OfficeToolCall,
  OfficeToolPlace,
  OfficeToolRuledAs,
} from "../../ports/office-tool.js";

/**
 * The Office tool of a declared Office action (the Office action convention): its name, input and
 * authority from the declaration, and `run` calling the owning module's one handler, as the
 * action's route does. `proposal` makes a call of it draftable as a Proposal: `draft` reads what the
 * call changes now, and `applyFor` carries it out for the user who applies it.
 * `groupsOf` adds the groups a call touches besides the action's own (`OfficeToolAuthority.groupsOf`),
 * and `redact` leaves a Secret value out of what cards show (`OfficeTool.redact`). `ruledAs` rules
 * a call by another group and subject than the declaration's, one of `alsoRuledBy`
 * (`OfficeToolAuthority.ruledAs`).
 */
export function officeActionTool<Input extends z.ZodObject>(
  action: OfficeAction<Input>,
  run: OfficeTool<Input>["run"],
  proposal?: Pick<OfficeTool<Input>, "draft" | "applyFor" | "redact"> & {
    readonly groupsOf?: (input: z.output<Input>) => Promise<readonly string[]>;
    readonly placesOf?: (
      input: z.output<Input>,
      call: OfficeToolCall,
    ) => Promise<readonly OfficeToolPlace[]>;
    readonly ruledAs?: (input: z.output<Input>) => Promise<OfficeToolRuledAs | undefined>;
    readonly alsoRuledBy?: readonly string[];
  },
): OfficeTool<Input> {
  const { groupsOf, placesOf, ruledAs, alsoRuledBy, ...drafting } = proposal ?? {};
  return {
    name: action.name,
    area: action.area,
    description: action.description,
    input: action.input,
    authority: {
      group: action.group,
      ...(action.onOwnWork && { onOwnWork: action.onOwnWork }),
      offLimitsToTools: action.offLimitsToTools,
      ...(action.stageOnly && { stageOnly: action.stageOnly }),
      title: action.title,
      subject: (input) => action.subject(action.input.parse(input)),
      ...(action.otherSubjects && {
        otherSubjects: (input: unknown) => action.otherSubjects!(action.input.parse(input)),
      }),
      ...(groupsOf && { groupsOf: (input: unknown) => groupsOf(action.input.parse(input)) }),
      ...(placesOf && {
        placesOf: (input: unknown, call: OfficeToolCall) =>
          placesOf(action.input.parse(input), call),
      }),
      ...(ruledAs && { ruledAs: (input: unknown) => ruledAs(action.input.parse(input)) }),
      ...(alsoRuledBy && { alsoRuledBy }),
    },
    run,
    ...drafting,
  };
}
