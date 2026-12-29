/** The fire alarm, under which no Android emulator starts (spec §2.8). */
export abstract class OfficeFireAlarm {
  abstract isOn(): Promise<boolean>;
}
