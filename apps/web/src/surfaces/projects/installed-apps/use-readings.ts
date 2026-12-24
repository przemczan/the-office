import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  InstalledApp,
  InstalledAppSummary,
  LookOperation,
  RunWithOutput,
} from "@the-office/contracts";
import { useEffect, useRef } from "react";
import {
  INSTALLED_APPS,
  installedAppQueries,
  readInstalledApp,
} from "../../../api/installed-apps.ts";
import { nowQueries } from "../../../api/notifications.ts";
import { FIRE_ALARM_ON } from "./installed-app-words.ts";

/**
 * Has the Server read again where the last reading is too old, once per app while the caller is
 * open: the page's own reading, so a refusal stays silent, as what holds it shows on the page.
 */
export function useReadIfOld(
  appIds: readonly string[],
  operation: LookOperation,
): { readonly reading: boolean } {
  const queryClient = useQueryClient();
  const asked = useRef(new Set<string>());
  const { mutate, isPending } = useMutation({
    mutationFn: (ids: readonly string[]) =>
      Promise.allSettled(ids.map((id) => readInstalledApp(id, operation, true))),
    onSettled: () => queryClient.invalidateQueries({ queryKey: INSTALLED_APPS }),
  });
  const ids = appIds.join(" ");
  useEffect(() => {
    const fresh = ids.split(" ").filter((id) => id !== "" && !asked.current.has(id));
    if (fresh.length === 0) return;
    for (const id of fresh) asked.current.add(id);
    mutate(fresh);
  }, [ids, mutate]);
  return { reading: isPending };
}

/** "The fire alarm is on.", while it is: nothing connects to a Server. */
export function useHeldByFireAlarm(): string | undefined {
  const fireAlarm = useQuery(nowQueries.now()).data?.fireAlarm ?? null;
  return fireAlarm === null ? undefined : `${FIRE_ALARM_ON}.`;
}

/** Why The Office would refuse to connect to the app's Server now; undefined while it would try. */
export function useHeldConnection({
  server,
}: Pick<InstalledAppSummary, "server">): string | undefined {
  const heldByFireAlarm = useHeldByFireAlarm();
  if (heldByFireAlarm !== undefined) return heldByFireAlarm;
  if (server.state === "host-key-not-confirmed") return `Confirm ${server.name}'s host key first.`;
  if (server.state === "host-key-changed") return `${server.name}'s host key changed.`;
  return undefined;
}

export interface NewestReadingShown {
  /** The newest that ran to its end; undefined while it loads or before the first. */
  readonly run: RunWithOutput | undefined;
  readonly loading: boolean;
  /** What went wrong showing or asking for it. */
  readonly error: Error | null;
  /** Why the newest asked for since didn't run or finish, whoever asked, in the service's words. */
  readonly notRead: string | undefined;
  readonly readAgain: () => void;
  /** Why it can't be read again now; undefined while it can. */
  readonly held: string | undefined;
  readonly reading: boolean;
}

/** An app's newest Status or Logs, and reading it again on the Server. */
export function useNewestReading(app: InstalledApp, operation: LookOperation): NewestReadingShown {
  const queryClient = useQueryClient();
  const query = installedAppQueries.newestReading(app.id, operation);
  const newest = useQuery(query);
  const heldConnection = useHeldConnection(app);
  const again = useMutation({
    mutationFn: () => readInstalledApp(app.id, operation, false),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: INSTALLED_APPS }),
  });
  return {
    run: newest.data?.run ?? undefined,
    loading: newest.isPending,
    error: again.error ?? newest.error,
    notRead: newest.data?.failure?.reason,
    readAgain: () => again.mutate(),
    held: app.commands[operation] === null ? "No command yet." : heldConnection,
    reading: again.isPending,
  };
}
