import type { DynamicModule } from "@nestjs/common";
import {
  startTestApplication,
  type TestApplication,
  type TestApplicationOptions,
} from "../test/test-application.js";
import { testDatabaseUrl } from "../test/test-database.js";
import { AppModule } from "./app.module.js";
import { EngineModule, ScriptedEngine, ScriptedEngineModule } from "./modules/engine/index.js";
import { GITHUB_SITE } from "./platform/config/github-site.js";

/** The composition root on `databaseUrl`, the run's shared one unless given, its data in `folder`. */
export function appModuleIn(folder: string, databaseUrl = testDatabaseUrl()): DynamicModule {
  return AppModule.register(
    {
      host: "127.0.0.1",
      port: 0,
      databaseUrl,
      officeDataDirectory: folder,
      gitHub: GITHUB_SITE,
    },
    { directory: folder, source: "built" },
  );
}

/** Serves the composition root as `appModuleIn` makes it, on a scripted engine with no scripts. */
export function startWholeApp(
  appModule: DynamicModule,
  options: Pick<TestApplicationOptions, "overrides" | "requestAccess"> = {},
): Promise<TestApplication> {
  return startTestApplication({
    imports: [appModule],
    moduleOverrides: [
      { module: EngineModule, useModule: ScriptedEngineModule.register(new ScriptedEngine([])) },
    ],
    ...options,
  });
}
