import {
  RUN_SCRIPT_DEFAULT_SECONDS,
  type runScriptParamsSchema,
  type runScriptResultSchema,
} from "@the-office/contracts";
import type { z } from "zod";
import { safeJson } from "./serialise.ts";

const RESULT_CHARACTERS = 15_000;

function evalAllowed(): boolean {
  try {
    return typeof new Function("return 1") === "function";
  } catch {
    return false;
  }
}

export async function runScript(
  params: z.infer<typeof runScriptParamsSchema>,
): Promise<z.infer<typeof runScriptResultSchema>> {
  if (!evalAllowed())
    throw new Error(
      "Scripts aren't allowed on this tab yet; reload the tab to allow them (the share needs operate access).",
    );
  const seconds = params.timeoutSeconds ?? RUN_SCRIPT_DEFAULT_SECONDS;
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
    body: string,
  ) => () => Promise<unknown>;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`The script didn't finish within ${seconds} s.`)),
      seconds * 1000,
    );
  });
  try {
    const value = await Promise.race([
      (async () => {
        try {
          return await new AsyncFunction(params.script)();
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw new Error(`The script threw: ${message}`, { cause: error });
        }
      })(),
      timeout,
    ]);
    return safeJson(value, RESULT_CHARACTERS);
  } finally {
    clearTimeout(timer);
  }
}
