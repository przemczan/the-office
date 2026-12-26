import { Injectable } from "@nestjs/common";
import { EngineCascade, RoleCards } from "../../../people/index.js";
import { EngineUses } from "../../../work/index.js";
import type { ExperimentStaffing } from "../../domain/experiment-problems.js";
import { ExperimentPeople } from "../../ports/experiment-people.js";

/** People's Role cards and engine cascade, and Work's use of the engine. */
@Injectable()
export class PeopleExperimentPeople extends ExperimentPeople {
  constructor(
    private readonly roleCards: RoleCards,
    private readonly cascade: EngineCascade,
    private readonly engineUses: EngineUses,
  ) {
    super();
  }

  implementer(): Promise<string | undefined> {
    return this.roleCards.holderOf("implements");
  }

  async staffing(
    projectId: string,
    chosen: { readonly roleKey: string | null; readonly engineId: string | null },
  ): Promise<ExperimentStaffing> {
    const { roleKey } = chosen;
    const role = roleKey === null ? undefined : await this.roleCards.find(roleKey);
    const engineId =
      chosen.engineId ??
      (role && (await this.cascade.engineFor(role.roleKey, { projectId }))?.engineId);
    const [engine] = engineId === undefined ? [] : await this.engineUses.of([engineId]);
    return {
      person: role && { name: role.card.name, editsFiles: role.card.permissionProfile.edit },
      engine,
    };
  }
}
