import { describe, expect, it } from "vitest";
import { withMentionedRecords, type ServerMention } from "../domain/mention.js";
import type { ThreadRepository } from "../ports/thread-repository.js";
import { MentionedRecords } from "./mentioned-records.js";
import { ServerMentionRegistry } from "./server-mention-registry.js";

const SERVER: ServerMention = { kind: "server", serverId: "server-1" };
const APP: ServerMention = { kind: "installed-app", installedAppId: "app-1" };

/** The mentioned records with only the Servers' source: no other record is read here. */
function recordsWith(servers: ServerMentionRegistry): MentionedRecords {
  const unused = {} as never;
  return new MentionedRecords(
    unused as ThreadRepository,
    unused,
    unused,
    unused,
    undefined,
    undefined,
    servers,
  );
}

describe("a message's mentioned Servers and Installed apps", () => {
  it("are read from the source registered, for the Role of the person answering", async () => {
    const registry = new ServerMentionRegistry();
    registry.register({
      recordFor: (roleKey, mention) => Promise.resolve(`${mention.kind} for ${roleKey}`),
    });

    const records = await recordsWith(registry).read("devops", [SERVER, APP]);

    expect(records.map(({ text }) => text)).toEqual([
      "server for devops",
      "installed-app for devops",
    ]);
  });

  it("are told as ones The Office doesn't have when there is no record", async () => {
    const records = await recordsWith(new ServerMentionRegistry()).read("devops", [SERVER, APP]);

    const said = withMentionedRecords("How are they?", records);

    expect(said).toContain("The Office has no Server server-1.");
    expect(said).toContain("The Office has no Installed app app-1.");
  });
});
