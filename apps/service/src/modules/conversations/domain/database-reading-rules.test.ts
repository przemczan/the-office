import { describe, expect, it } from "vitest";
import { planProblems, queryTextProblems, refusedByName } from "./database-reading-rules.js";

const noneRefused = (): boolean => false;

describe("refusedByName", () => {
  it.each([
    "pg_advisory_lock",
    "pg_try_advisory_lock_shared",
    "pg_advisory_xact_lock",
    "pg_sleep_for",
    "pg_terminate_backend",
    "set_config",
    "query_to_xml",
    "table_to_xmlschema",
    "dblink_exec",
    "lo_import",
    "PG_SLEEP",
  ])("refuses %s", (name) => {
    expect(refusedByName(name)).toBe(true);
  });

  it.each(["count", "now", "jsonb_array_length", "date_trunc", "to_char"])("calls %s", (name) => {
    expect(refusedByName(name)).toBe(false);
  });
});

describe("queryTextProblems", () => {
  it("passes a query calling only functions anyone may call", () => {
    expect(
      queryTextProblems("SELECT count(*), max(created_at) FROM tasks LIMIT 5", refusedByName),
    ).toEqual([]);
  });

  it.each([
    ["in a LIMIT, which no plan shows", "SELECT 1 LIMIT pg_advisory_lock(7)::text::int"],
    ["schema-qualified", "SELECT pg_catalog.pg_sleep(1)"],
    ["in capitals", "SELECT PG_SLEEP(1)"],
    ["quoted", 'SELECT "pg_sleep"(1)'],
    ["past a line comment", "SELECT pg_sleep -- wait\n(1)"],
    ["past a nested block comment", "SELECT pg_sleep /* a /* b */ c */ (1)"],
    ["after a quote inside a string", "SELECT '\"', pg_sleep(1), length('\"(')"],
  ])("finds a refused call %s", (_, sql) => {
    expect(queryTextProblems(sql, refusedByName)).toEqual([
      expect.stringMatching(/^It calls pg_(sleep|advisory_lock), which isn't called\.$/),
    ]);
  });

  it("reads a longer name as itself, not a refused one it ends with", () => {
    expect(queryTextProblems("SELECT my_pg_sleep(1)", refusedByName)).toEqual([]);
  });

  it("refuses a name written with Unicode escapes", () => {
    expect(queryTextProblems('SELECT U&"pg\\005fsleep"(1)', noneRefused)).toEqual([
      'It writes a name with Unicode escapes (U&"…"); write names plainly.',
    ]);
  });
});

describe("planProblems", () => {
  it("passes a plan reading The Office's own table with a function anyone may call", () => {
    const plan = [
      {
        Plan: {
          "Node Type": "Aggregate",
          Output: ["count(*)"],
          Plans: [{ "Node Type": "Seq Scan", "Relation Name": "tasks", Schema: "public" }],
        },
      },
    ];

    expect(planProblems(plan, noneRefused)).toEqual([]);
  });

  it("finds a refused call in a nested node's expression, quoted or not", () => {
    const plan = [
      {
        Plan: {
          "Node Type": "Result",
          Plans: [
            { "Node Type": "Result", Filter: "pg_advisory_lock('1'::bigint) AND \"Odd\"(1)" },
          ],
        },
      },
    ];

    expect(planProblems(plan, (name) => name === "Odd" || refusedByName(name))).toEqual([
      "It calls pg_advisory_lock, which isn't called.",
      "It calls Odd, which isn't called.",
    ]);
  });

  it("refuses a function scan outside pg_catalog", () => {
    const plan = [
      { Plan: { "Node Type": "Function Scan", "Function Name": "mine", Schema: "public" } },
    ];

    expect(planProblems(plan, noneRefused)).toEqual(["It calls public.mine, which isn't called."]);
  });

  it("refuses a write from a CTE once, however many nodes say it", () => {
    const plan = [
      {
        Plan: {
          "Node Type": "CTE Scan",
          Plans: [{ "Node Type": "ModifyTable" }, { "Node Type": "LockRows" }],
        },
      },
    ];

    expect(planProblems(plan, noneRefused)).toEqual([
      "It writes or locks rows; only reading queries run.",
    ]);
  });
});
