import {
  autoModeAnswerer,
  type ExcludedAnswerer,
  DUTIES,
  Duties,
  type AutoModeAnswerers,
  type DecisionTopicKey,
  type DutyKey,
} from "../../people/index.js";

/**
 * Who holds each duty, for tests that stand in for People: its default Role key, hired or not,
 * until a test moves it to another Role or to nobody.
 */
export class DutiesStandIn implements Pick<
  Duties,
  "heldBy" | "holders" | "holderOf" | "answererInAutoMode"
> {
  private readonly holding = new Map<DutyKey, string | undefined>(
    DUTIES.map((duty) => [duty.key, duty.defaultRoleKey]),
  );

  /** The Roles that can't be consulted; everyone else can. */
  readonly notConsultants = new Set<string>();

  /** `duty` goes to the Role keyed `roleKey`, or to nobody. */
  set(duty: DutyKey, roleKey: string | undefined): void {
    this.holding.set(duty, roleKey);
  }

  holderOf(duty: DutyKey): Promise<string | undefined> {
    return Promise.resolve(this.holding.get(duty));
  }

  heldBy(roleKey: string): Promise<DutyKey[]> {
    return Promise.resolve(
      DUTIES.filter((duty) => this.holding.get(duty.key) === roleKey).map((duty) => duty.key),
    );
  }

  async answererInAutoMode(
    topic: DecisionTopicKey,
    excluding: readonly ExcludedAnswerer[],
  ): Promise<AutoModeAnswerers> {
    const holders = await this.holders();
    const consultants = new Set(
      [...holders.values()].filter((key) => !this.notConsultants.has(key)),
    );
    return autoModeAnswerer(topic, { holders, consultants, excluding });
  }

  holders(): Promise<ReadonlyMap<DutyKey, string>> {
    return Promise.resolve(
      new Map(
        [...this.holding].flatMap(([duty, roleKey]) =>
          roleKey === undefined ? [] : [[duty, roleKey] as const],
        ),
      ),
    );
  }
}

/** People's `Duties`, as `standIn` answers it. */
export function dutiesProvider(standIn: DutiesStandIn = new DutiesStandIn()): {
  readonly provide: typeof Duties;
  readonly useValue: DutiesStandIn;
} {
  return { provide: Duties, useValue: standIn };
}
