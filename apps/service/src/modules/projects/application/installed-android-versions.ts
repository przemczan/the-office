import { Injectable } from "@nestjs/common";

export type InstalledAndroidVersionLister = () => Promise<readonly string[]>;

/**
 * The Android versions installed on the workstation, by name, which the Devices module registers a
 * lister for as it starts, so a Project's choice is checked without Projects calling Devices.
 */
@Injectable()
export class InstalledAndroidVersions {
  private lister: InstalledAndroidVersionLister | undefined;

  register(lister: InstalledAndroidVersionLister): void {
    this.lister = lister;
  }

  /** Read at each call, never kept, so a version installed or removed shows at once (spec §2.13.1). */
  async read(): Promise<readonly string[]> {
    return (await this.lister?.()) ?? [];
  }
}
