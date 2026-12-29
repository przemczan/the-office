import { Injectable, type OnModuleInit } from "@nestjs/common";
import { InstalledAndroidVersions, ProjectService } from "../../../projects/index.js";
import type { AndroidVersionChoice } from "../../domain/android-emulator.js";
import { AndroidEmulators } from "../../ports/android-emulators.js";
import { ProjectAndroidVersions } from "../../ports/project-android-versions.js";

/** The Project's own choice, and the versions installed told to Projects, which refuses any other. */
@Injectable()
export class ProjectsAndroidVersions extends ProjectAndroidVersions implements OnModuleInit {
  constructor(
    private readonly projects: ProjectService,
    private readonly installed: InstalledAndroidVersions,
    private readonly emulators: AndroidEmulators,
  ) {
    super();
  }

  onModuleInit(): void {
    this.installed.register(async () =>
      (await this.emulators.workstation()).versions.map(({ name }) => name),
    );
  }

  async choiceOf(projectId: string): Promise<AndroidVersionChoice> {
    const { name, androidVersion } = await this.projects.read(projectId);
    return { projectName: name, version: androidVersion };
  }
}
