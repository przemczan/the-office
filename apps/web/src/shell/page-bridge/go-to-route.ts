import type { goToRouteParamsSchema, goToRouteResultSchema } from "@the-office/contracts";
import type { z } from "zod";
import { capped, redactedRoute } from "./redaction.ts";

/** Whether `path` stays on this origin: one leading slash, no backslash, same origin once resolved. */
export function isAppPath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return false;
  try {
    return new URL(path, location.origin).origin === location.origin;
  } catch {
    return false;
  }
}

export async function goToRoute(
  params: z.infer<typeof goToRouteParamsSchema>,
  navigate: (path: string) => Promise<void>,
): Promise<z.infer<typeof goToRouteResultSchema>> {
  if (!isAppPath(params.path)) throw new Error("Only paths of the app are allowed.");
  await navigate(params.path);
  // The title is set by an effect after the route renders.
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  return { route: redactedRoute(location), title: capped(document.title, 200) };
}
