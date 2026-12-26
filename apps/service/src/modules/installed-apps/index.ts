export { InstalledAppsModule } from "./installed-apps.module.js";
/** For the end-to-end service, which connects to no real Server. */
export { ScriptedServerConnections } from "./adapters/ssh/scripted-server-connections.js";
export { InstalledAppRepository } from "./ports/installed-app-repository.js";
export { ServerConnections } from "./ports/server-connections.js";
export { AppsForAgents, type AppForPerson } from "./adapters/office-tools/apps-for-agents.js";
export {
  AppNotReadable,
  InstalledAppsForTools,
  type AppForTools,
  type ReadingForTool,
  type StatusForTool,
} from "./application/installed-apps-for-tools.js";
