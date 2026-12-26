import { Injectable } from "@nestjs/common";

/**
 * The Experiments whose run environments the startup sweep stops rather than removes (spec §5.5,
 * "Run environments after a restart"). Experiments calls this module, so it registers itself here
 * as it starts; until then none goes on.
 */
@Injectable()
export class ExperimentsGoingOn {
  private read: () => Promise<readonly string[]> = () => Promise.resolve([]);

  /** `read` answers the ids of the Experiments started and not ended. */
  provide(read: () => Promise<readonly string[]>): void {
    this.read = read;
  }

  goingOn(): Promise<readonly string[]> {
    return this.read();
  }
}
