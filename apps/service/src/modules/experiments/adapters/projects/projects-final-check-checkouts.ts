import { Injectable } from "@nestjs/common";
import { FinalCheckCheckouts as ProjectsCheckouts } from "../../../projects/index.js";
import type { ScoringPlace } from "../../domain/scoring.js";
import { FinalCheckCheckouts, type FinalCheckVersion } from "../../ports/final-check-checkouts.js";

@Injectable()
export class ProjectsFinalCheckCheckouts extends FinalCheckCheckouts {
  constructor(private readonly checkouts: ProjectsCheckouts) {
    super();
  }

  open(version: FinalCheckVersion, commit: string): Promise<void> {
    return this.checkouts.open(version, commit);
  }

  placeOf(version: FinalCheckVersion): ScoringPlace {
    return {
      run: ({ kind, ...command }) =>
        this.checkouts.run(version, { ...command, readsData: kind === "score" }),
      // Each checkout is new, so no install ever stands.
      installed: () => Promise.resolve(),
    };
  }

  remove(version: FinalCheckVersion): Promise<void> {
    return this.checkouts.remove(version);
  }

  sweep(): Promise<void> {
    return this.checkouts.sweep();
  }
}
