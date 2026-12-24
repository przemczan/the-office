import { describe, expect, it } from "vitest";
import type { AuthorityValue } from "./authority.js";
import {
  agentCallOutcome,
  INSTALLED_APP_LEVELS,
  levelOf,
  permissionsOfLevel,
} from "./installed-app-levels.js";
import { agentPermissionSchema, type AgentPermission } from "./installed-apps.js";

const NOTHING = {
  status: "off",
  logs: "off",
  restart: "off",
  "back-up": "off",
  update: "off",
  "any-command": "off",
} as const;
const LOOK_ONLY = { ...NOTHING, status: "allowed", logs: "allowed" } as const;
const APPROVED = {
  ...LOOK_ONLY,
  restart: "asked-first",
  "back-up": "asked-first",
  update: "asked-first",
} as const;
const FULL_ACCESS = {
  ...LOOK_ONLY,
  restart: "allowed",
  "back-up": "allowed",
  update: "allowed",
  "any-command": "asked-first",
} as const;

describe("the levels", () => {
  it("write their first settings, and are read back from them", () => {
    expect(INSTALLED_APP_LEVELS.map((level) => [level.name, permissionsOfLevel(level)])).toEqual([
      ["Nothing", NOTHING],
      ["Look only", LOOK_ONLY],
      ["Look and approved operations", APPROVED],
      ["Full access", FULL_ACCESS],
    ]);
    for (const level of INSTALLED_APP_LEVELS) {
      expect(levelOf(permissionsOfLevel(level))).toBe(level);
    }
  });

  it("keep an approved operation that is Allowed, and call what fits none Custom", () => {
    expect(levelOf({ ...APPROVED, restart: "allowed" })?.name).toBe("Look and approved operations");
    expect(levelOf({ ...FULL_ACCESS, "any-command": "allowed" })?.name).toBe("Full access");
    expect(levelOf({ ...FULL_ACCESS, update: "asked-first" })?.name).toBe("Full access");
    expect(levelOf({ ...LOOK_ONLY, "any-command": "asked-first" })).toBeUndefined();
    expect(levelOf({ ...LOOK_ONLY, logs: "off" })).toBeUndefined();
    expect(levelOf({ ...LOOK_ONLY, restart: "allowed" })).toBeUndefined();
  });

  it("change nothing of the settings when one is dropped", () => {
    const withoutLookOnly = INSTALLED_APP_LEVELS.filter(({ key }) => key !== "look-only");
    expect(levelOf(LOOK_ONLY, withoutLookOnly)).toBeUndefined();
  });
});

describe("an app's setting with a person's Authority", () => {
  const cards: readonly AuthorityValue[] = [
    { kind: "allowed" },
    { kind: "consult", role: "cto" },
    { kind: "ask-me" },
    { kind: "proposal" },
    { kind: "never" },
  ];
  const outcomes: Readonly<Record<AgentPermission, readonly string[]>> = {
    allowed: ["runs", "asks-a-person", "asks-the-user", "asks-the-user", "refused"],
    "asked-first": ["asks-the-user", "asks-the-user", "asks-the-user", "asks-the-user", "refused"],
    off: ["refused", "refused", "refused", "refused", "refused"],
  };

  it.each(agentPermissionSchema.options)("the stricter wins at %s", (permission) => {
    expect(cards.map((card) => agentCallOutcome(permission, card).kind)).toEqual(
      outcomes[permission],
    );
  });
});
