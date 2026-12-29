import { Injectable } from "@nestjs/common";

/**
 * Since when each Android emulator's screen is recorded, by the emulator's id: kept in memory, as a
 * recording ends with The Office. `EmulatorCaptures` keeps it and `EmulatorLine` tells it.
 */
@Injectable()
export class RecordingsGoingOn {
  private readonly startedAt = new Map<string, Date>();

  started(emulatorId: string, at: Date): void {
    this.startedAt.set(emulatorId, at);
  }

  ended(emulatorId: string): void {
    this.startedAt.delete(emulatorId);
  }

  sinceOf(emulatorId: string): Date | undefined {
    return this.startedAt.get(emulatorId);
  }
}
