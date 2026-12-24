import type { InstalledApp } from "@the-office/contracts";
import { createContext, useContext } from "react";

export const OpenInstalledAppContext = createContext<InstalledApp | undefined>(undefined);

/** The Installed app whose page is open, for its tabs. */
export function useOpenInstalledApp(): InstalledApp {
  const app = useContext(OpenInstalledAppContext);
  if (app === undefined) throw new Error("No InstalledAppPage above this component");
  return app;
}
