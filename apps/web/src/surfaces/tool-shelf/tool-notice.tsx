import { useQuery } from "@tanstack/react-query";
import type { FireAlarmWay, ShelfTool, ShelfToolVersion } from "@the-office/contracts";
import { Button } from "@the-office/ui";
import type { ReactNode } from "react";
import { nowQueries } from "../../api/notifications.ts";
import { AskForAFix } from "./ask-for-a-fix.tsx";
import { stopWords } from "./background-words.ts";
import { StartAgain } from "./start-again.tsx";
import { asksForWords, stopOf, useOpenReview, waitingVersionOf } from "./version-review.ts";

/**
 * The one notice over a tool's page: the fire alarm, then its background part stopped, then a
 * version that waits, then one that is ready (spec screens/tool-shelf.md, "Tool tab").
 */
export function ToolNotice({
  tool,
  openVersion,
  onReload,
}: {
  readonly tool: ShelfTool;
  /** The version its page was opened with. */
  readonly openVersion: number;
  readonly onReload: () => void;
}): ReactNode {
  const alarm = useQuery(nowQueries.now()).data?.fireAlarm;
  const held = alarm && heldByAlarmWords(tool, alarm.way);
  if (held) {
    return (
      <div className="tool-notice" data-tone="danger" role="status">
        <span>
          <b>The fire alarm is on.</b> {held}
        </span>
      </div>
    );
  }
  const stopped = stopOf(tool);
  if (stopped) {
    const { when, why } = stopWords(stopped);
    return (
      <div className="tool-notice" data-tone="danger" role="status">
        <span>
          <b>{when}</b> {why}
        </span>
        <AskForAFix tool={tool} />
        <StartAgain tool={tool} />
      </div>
    );
  }
  const waiting = waitingVersionOf(tool);
  if (waiting) return <VersionWaits tool={tool} version={waiting} />;
  if (tool.versionInUse === openVersion) return null;
  return (
    <div className="tool-notice" role="status">
      <span>
        <b>Version {tool.versionInUse} is ready.</b> You have version {openVersion} open.
      </span>
      <Button size="sm" variant="secondary" onClick={onReload}>
        Reload
      </Button>
    </div>
  );
}

const BOTH = new Intl.ListFormat("en", { type: "conjunction" });

/** What the tool can't do under the alarm; nothing for a tool the alarm doesn't touch. */
function heldByAlarmWords(tool: ShelfTool, way: FireAlarmWay): string | undefined {
  const mayCreate = (key: "create-ideas" | "create-tasks"): boolean =>
    tool.access.some((access) => access.key === key && access.setting !== "off");
  // Only the strictest way refuses a create; every way holds the background runs back.
  const refused =
    way === "asap"
      ? [
          ...(mayCreate("create-tasks") ? ["Tasks"] : []),
          ...(mayCreate("create-ideas") ? ["Ideas"] : []),
        ]
      : [];
  const runsWait = tool.backgroundState === "on";
  if (refused.length === 0) {
    return runsWait ? "Its background runs wait for the all clear." : undefined;
  }
  const cannot = `${tool.name} can't create ${BOTH.format(refused)}`;
  return runsWait ? `${cannot}, and its background runs wait for the all clear.` : `${cannot}.`;
}

/** The notice that a version waits, while the one in use goes on. */
function VersionWaits({
  tool,
  version,
}: {
  readonly tool: ShelfTool;
  readonly version: ShelfToolVersion;
}): ReactNode {
  const openReview = useOpenReview();
  return (
    <div className="tool-notice" role="status">
      <span>
        <b>Version {version.number} waits for you.</b> {asksForWords(tool, version)} Version{" "}
        {tool.versionInUse} goes on meanwhile.
      </span>
      <Button size="sm" variant="secondary" onClick={() => openReview(version.number)}>
        Review
      </Button>
    </div>
  );
}
