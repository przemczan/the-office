import {
  CONSOLE_BUFFER_ENTRIES,
  type ConsoleEntry,
  type readConsoleParamsSchema,
} from "@the-office/contracts";
import type { z } from "zod";
import { newestFirstPage } from "./paging.ts";
import { capped } from "./redaction.ts";

/** The longest one console entry's message, cut when it is logged. */
export const CONSOLE_MESSAGE_CHARACTERS = 2000;

const CONSOLE_LEVELS = ["error", "warn", "info", "log", "debug"] as const;
type ConsoleLevel = (typeof CONSOLE_LEVELS)[number];

type ReadParams = z.infer<typeof readConsoleParamsSchema>;

/** One logged value as text; never throws, and cut to the message limit. */
export function stringifiedValue(value: unknown): string {
  if (typeof value === "string") return capped(value, CONSOLE_MESSAGE_CHARACTERS);
  if (value instanceof Error) {
    return capped(value.stack ?? `${value.name}: ${value.message}`, CONSOLE_MESSAGE_CHARACTERS);
  }
  if (value === undefined) return "undefined";
  if (typeof value === "function") return `[function ${value.name || "anonymous"}]`;
  if (typeof value === "symbol" || typeof value === "bigint") return String(value);
  try {
    const seen = new WeakSet<object>();
    const text = JSON.stringify(value, (_key, each: unknown) => {
      if (typeof each === "bigint") return String(each);
      if (typeof each === "object" && each !== null) {
        if (seen.has(each)) return "[circular]";
        seen.add(each);
      }
      return each;
    });
    return capped(text ?? String(value), CONSOLE_MESSAGE_CHARACTERS);
  } catch {
    return "[not readable]";
  }
}

/**
 * The page's last console entries, newest last. Each entry is stringified and cut as it is logged;
 * the arguments themselves are never kept, so a logged object is never held alive.
 */
export class ConsoleBuffer {
  private entries: ConsoleEntry[] = [];
  private next = 0;

  constructor(private readonly capacity: number = CONSOLE_BUFFER_ENTRIES) {}

  record(level: ConsoleEntry["level"], args: readonly unknown[], now: Date = new Date()): void {
    const message = capped(args.map(stringifiedValue).join(" "), CONSOLE_MESSAGE_CHARACTERS);
    this.entries.push({ sequence: this.next++, level, at: now.toISOString(), message });
    if (this.entries.length > this.capacity)
      this.entries.splice(0, this.entries.length - this.capacity);
  }

  read({ level, limit, before }: ReadParams) {
    const wanted = this.entries.filter(
      (entry) =>
        level === undefined ||
        entry.level === level ||
        (level === "error" &&
          (entry.level === "uncaught-error" || entry.level === "unhandled-rejection")),
    );
    return newestFirstPage(wanted, { limit, before });
  }
}

export const consoleBuffer = new ConsoleBuffer();

let installed = false;

/**
 * Records the console, the window's errors and unhandled rejections into `consoleBuffer`, once; each
 * console method still does what it did. Run at page load, in every tab, so a share finds what
 * happened before it.
 */
export function installConsoleBuffer(
  target: Console = console,
  events: Pick<Window, "addEventListener"> = window,
  buffer: ConsoleBuffer = consoleBuffer,
): void {
  if (installed && buffer === consoleBuffer) return;
  if (buffer === consoleBuffer) installed = true;
  for (const level of CONSOLE_LEVELS) wrap(target, level, buffer);
  events.addEventListener("error", (event) => {
    const where = event.filename ? ` (${event.filename}:${event.lineno})` : "";
    buffer.record("uncaught-error", [`${event.error ?? event.message}${where}`]);
  });
  events.addEventListener("unhandledrejection", (event) => {
    buffer.record("unhandled-rejection", [(event as PromiseRejectionEvent).reason]);
  });
}

function wrap(target: Console, level: ConsoleLevel, buffer: ConsoleBuffer): void {
  const original = target[level].bind(target) as (...args: unknown[]) => void;
  target[level] = (...args: unknown[]) => {
    try {
      buffer.record(level, args);
    } catch {
      // Recording never breaks the page's own logging.
    }
    original(...args);
  };
}
