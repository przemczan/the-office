import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

interface WatchedEmulator {
  /** The emulator whose screen is open under its row; undefined while none is. */
  readonly watchedId: string | undefined;
  readonly watch: (emulatorId: string | undefined) => void;
}

const WatchedEmulatorContext = createContext<WatchedEmulator | undefined>(undefined);

/**
 * Holds which emulator's screen is watched for as long as the Task page is open, as its Devices
 * section goes away with the Overview tab.
 */
export function WatchedEmulatorProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const [watchedId, watch] = useState<string>();
  const value = useMemo(() => ({ watchedId, watch }), [watchedId]);
  return <WatchedEmulatorContext value={value}>{children}</WatchedEmulatorContext>;
}

export function useWatchedEmulator(): WatchedEmulator {
  const watched = useContext(WatchedEmulatorContext);
  if (!watched) throw new Error("The Devices section is outside WatchedEmulatorProvider.");
  return watched;
}
