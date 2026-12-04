import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import {
  EngineReferenceMoves,
  movedEngineId,
  type EngineRemoval,
  type MovedEngineReference,
} from "../../engine/index.js";
import type { Role } from "../domain/role.js";
import { personEngineMoved } from "../domain/role-changes.js";
import { RoleRepository } from "../ports/role-repository.js";

/**
 * Moves each person's engine naming an engine being removed to the replacement, or to none ("the
 * place's engine") when it is the only engine, as one more version of their Role card (spec §5.4.5,
 * "Removing an engine"). People let go move too, so they come back on a listed engine. Engine's
 * check of the removal has weighed the moved levels already, so they aren't checked again here.
 */
@Injectable()
export class PersonEngineMoves implements OnModuleInit {
  constructor(
    private readonly repository: RoleRepository,
    private readonly events: EventBus,
    private readonly referenceMoves: EngineReferenceMoves,
  ) {}

  onModuleInit(): void {
    this.referenceMoves.register({
      movesOf: (removal) => this.personEngineMovesOf(removal),
      move: (removal) => this.movePersonEngines(removal),
    });
  }

  async personEngineMovesOf(removal: EngineRemoval): Promise<MovedEngineReference[]> {
    return (await this.peopleNaming(removal.engineId)).map(({ key, card }) => ({
      project: null,
      work: null,
      person: { roleKey: key, name: card.name },
      from: removal.engineId,
      to: removal.replacement?.id ?? null,
    }));
  }

  async movePersonEngines(removal: EngineRemoval): Promise<void> {
    for (const { key } of await this.peopleNaming(removal.engineId)) {
      const { event } = await this.repository.update(key, (stored) =>
        stored.card.engineId === removal.engineId
          ? personEngineMoved(stored, movedEngineId(removal.engineId, removal), new Date())
          : undefined,
      );
      if (event) await this.events.publish(event);
    }
  }

  private async peopleNaming(engineId: string): Promise<readonly Role[]> {
    return (await this.repository.list()).filter(({ card }) => card.engineId === engineId);
  }
}
