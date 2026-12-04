import { Injectable } from "@nestjs/common";
import type { EngineId } from "../../engine/index.js";

/** A person's card about to name another engine, or none: the engine it names before and after. */
export interface PersonEngineSave {
  readonly roleKey: string;
  readonly from: EngineId | null;
  readonly to: EngineId | null;
}

/** What makes a card save refused, in the UI's words; none lets it through. */
export type RoleCardCheck = (save: PersonEngineSave) => Promise<readonly string[]>;

/**
 * The checks every save of a Role card passes before it is kept, filled by other modules as they
 * start (the module template's registry), such as the engine check on the engine a person names
 * (spec §5.4.5). With none registered, every save the card's rules allow passes.
 */
@Injectable()
export class RoleCardChecks {
  private readonly checks: RoleCardCheck[] = [];

  register(check: RoleCardCheck): void {
    this.checks.push(check);
  }

  async problemsOf(save: PersonEngineSave): Promise<readonly string[]> {
    const problems = await Promise.all(this.checks.map((check) => check(save)));
    return problems.flat();
  }
}
