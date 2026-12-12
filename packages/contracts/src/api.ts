import { z } from "zod";

/** Where the service's API answers; every other path is the web app's. */
export const API_PATH = "/api";

/**
 * How many of a kind are counted now against its "at once" limit, which Settings › Office limits
 * shows beside the limit; each module that enforces the limit answers its own:
 * - GET /run-environments/in-use: the Tasks' run environments holding a slot of Run environments
 *   at once;
 * - GET /test-instances/in-use: the test instances Building, Installing or Running that take a
 *   slot of Test instances at once (a build an Install on a device instance launched counts as
 *   that instance);
 * - GET /action-runs/in-use: the Project command runs of Actions running, against Actions at once.
 */
export const inUseSchema = z.object({ inUse: z.int().nonnegative() });
export type InUse = z.infer<typeof inUseSchema>;
