import { z } from "zod";

/** The query of a read that fetches the Project's remote first only when `fetch` is "1". */
export const fetchQuerySchema = z.object({
  fetch: z
    .enum(["0", "1"])
    .default("0")
    .transform((fetch) => fetch === "1"),
});
