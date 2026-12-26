import { describe, expect, it } from "vitest";
import { OTHER_SITES, SITES_A_RUN } from "../domain/refused-site.js";
import { SiteNotNamed, ToolCallRefused, type ToolRequestAnswer } from "../domain/tool-call.js";
import { RunOffice } from "./run-office.js";
import type { ToolCalls } from "./tool-calls.js";

const RUN = { toolId: "tool", version: 1, page: "run", openedBy: null };

function officeAnswering(answer: (address: string) => ToolRequestAnswer) {
  const calls = {
    answer: async (_run: unknown, { request }: { request: { address: string } }) =>
      answer(request.address),
  } as unknown as ToolCalls;
  const office = new RunOffice(calls, RUN);
  const ask = (address: string) =>
    office
      .answer({ call: "fetch", request: { address, method: "GET", headers: [], body: null } })
      .catch(() => undefined);
  return { office, ask };
}

describe("a run's requests", () => {
  it("tell the sites refused from those that failed, and where a redirect came from", async () => {
    const { office, ask } = officeAnswering((address) => {
      if (address.includes("moved")) throw new SiteNotNamed("files.example");
      if (address.includes("dead")) throw new ToolCallRefused("no-answer", "It didn't answer.");
      throw new SiteNotNamed("other.example");
    });
    await ask("https://moved.example/");
    await ask("https://dead.example/");
    await ask("https://other.example/");
    await ask("https://other.example/");

    expect(office.work.requests).toEqual([
      { site: "files.example", requests: 1, bytes: 0, failed: 1, refused: 1 },
      { site: "moved.example", requests: 1, bytes: 0, failed: 1, refused: 0 },
      { site: "dead.example", requests: 1, bytes: 0, failed: 1, refused: 0 },
      { site: "other.example", requests: 2, bytes: 0, failed: 2, refused: 2 },
    ]);
  });

  it("list so many sites by name, and the rest together", async () => {
    const { office, ask } = officeAnswering((address) => {
      throw new SiteNotNamed(new URL(address).host);
    });
    for (let each = 0; each < SITES_A_RUN + 3; each++) await ask(`https://s${each}.example/`);

    expect(office.work.requests).toHaveLength(SITES_A_RUN + 1);
    expect(office.work.requests.at(-1)).toMatchObject({ site: OTHER_SITES, refused: 3 });
  });
});
