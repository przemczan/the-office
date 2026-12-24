import { Injectable, type OnModuleInit } from "@nestjs/common";
import { z } from "zod";
import { OfficeToolRegistry, type OfficeToolResult } from "../../../engine/index.js";
import { DatabaseAnswerMaskRegistry } from "../../application/database-answer-mask-registry.js";
import { QUERY_DATABASE_TOOL } from "../../domain/session-instructions.js";
import {
  DatabaseReading,
  ROWS_READ,
  type DatabaseRows,
  type ReadableTable,
} from "../../ports/database-reading.js";
import type { TextMask } from "../../ports/project-output-masks.js";
import { refusal } from "./command-output-words.js";

const DESCRIPTION = `Reads The Office's own database with one SQL query, read-only, to diagnose The Office or answer a question about its records (how long Tasks took, what a Stage run used, how many Threads a Project had). It changes nothing, so it works whether changes are allowed or not. With no argument it lists the tables you may read; with table, that table's columns and their types; with sql, it runs that one query and answers its rows, at most ${ROWS_READ}, each long value cut. Only a query runs (SELECT, WITH, VALUES or TABLE), in a read-only transaction that is always rolled back, with a 10-second limit. A query that writes or locks rows, reads a table outside The Office's own or one holding secrets or credentials (users and their sign-ins, keys, engines, MCP servers, Projects and their environment checks and test targets, Servers and Installed apps), or calls a function that acts beyond reading (advisory locks, settings, files, sleeping, running SQL) is refused with why. Prefer the reading tools (read_task, read_stage_history and the like) for one record; use this for what spans many.`;

const input = z.object({
  table: z.string().optional().describe("A table's name, to list its columns and their types."),
  sql: z.string().optional().describe("One SQL query to run, such as SELECT … FROM tasks …."),
});

type Input = z.infer<typeof input>;

/** How many characters of one value the answer gives. */
const VALUE_CHARACTERS = 300;

/** How many characters of rows the answer gives at most, past which it says the rows were cut. */
const ROWS_CHARACTERS = 40_000;

/**
 * The Office tool the Caretaker reads The Office's database with (spec §6 › Reading the database):
 * the readable tables, one table's columns, or one query's rows, through `DatabaseReading`, which
 * refuses what may not be read. No Authority row rules it, since it changes nothing.
 */
@Injectable()
export class DatabaseQueryOfficeTools implements OnModuleInit {
  constructor(
    private readonly registry: OfficeToolRegistry,
    private readonly database: DatabaseReading,
    private readonly masks: DatabaseAnswerMaskRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: QUERY_DATABASE_TOOL,
      area: "core",
      description: DESCRIPTION,
      input,
      run: (given) => this.run(given),
    });
  }

  private async run(given: Input): Promise<OfficeToolResult> {
    const sql = given.sql?.trim() ?? "";
    if (sql !== "") return this.query(sql);
    const tables = await this.database.tables();
    const table = given.table?.trim() ?? "";
    if (table === "") return { text: tableList(tables), isError: false };
    const found = tables.find(({ name }) => name === table);
    if (!found) {
      return refusal(
        `There is no table "${table}" you may read; call with no argument to list them.`,
      );
    }
    return { text: columnList(found), isError: false };
  }

  private async query(sql: string): Promise<OfficeToolResult> {
    const outcome = await this.database.query(sql);
    const mask = await this.masks.current();
    switch (outcome.kind) {
      case "rows":
        return { text: rowsText(outcome, mask), isError: false };
      case "refused":
        return refusal(
          `The Office doesn't run this query:\n${outcome.reasons.map((reason) => `- ${reason}`).join("\n")}`,
        );
      case "failed":
        return refusal(`The query failed: ${mask.mask(outcome.message)}`);
    }
  }
}

function tableList(tables: readonly ReadableTable[]): string {
  return `The tables you may read (give table for one's columns):\n${tables.map(({ name }) => name).join(", ")}`;
}

function columnList({ name, columns }: ReadableTable): string {
  return `${name}:\n${columns.map((column) => `- ${column.name} ${column.type}`).join("\n")}`;
}

/** The rows as lines of values split by " | ", under their columns' names. */
function rowsText({ columns, rows, more }: DatabaseRows, mask: TextMask): string {
  if (rows.length === 0) return `No rows.\n${columns.join(" | ")}`;
  const lines = [columns.join(" | ")];
  let characters = 0;
  for (const row of rows) {
    const line = row.map((value) => valueText(masked(value, mask))).join(" | ");
    characters += line.length;
    if (characters > ROWS_CHARACTERS) {
      lines.push(`… the rows from row ${lines.length} on are cut: narrow the query.`);
      return lines.join("\n");
    }
    lines.push(line);
  }
  const count = more
    ? `The first ${ROWS_READ} rows; the query has more: narrow it or add LIMIT and OFFSET.`
    : `${rows.length} ${rows.length === 1 ? "row" : "rows"}.`;
  return [count, ...lines].join("\n");
}

/** Each text in the value masked before it is written as JSON, whose escapes would break a match. */
function masked(value: unknown, mask: TextMask): unknown {
  if (typeof value === "string") return mask.mask(value);
  if (Array.isArray(value)) return value.map((item) => masked(item, mask));
  if (typeof value !== "object" || value === null) return value;
  if (value instanceof Date || Buffer.isBuffer(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, masked(item, mask)]));
}

function valueText(value: unknown): string {
  const text = valueAsText(value).replaceAll(/\r?\n/g, "\\n");
  return text.length > VALUE_CHARACTERS ? `${text.slice(0, VALUE_CHARACTERS)}…` : text;
}

function valueAsText(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return `\\x${value.toString("hex")}`;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value as string | number | boolean | bigint);
}
