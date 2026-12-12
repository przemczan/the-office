import { useNavigate, useSearch } from "@tanstack/react-router";
import { Tabs } from "@the-office/ui";
import { useEffect, useRef, type ReactNode } from "react";
import { usePageHeading } from "../../../shell/page-heading.tsx";
import { AtOnceTab, FEWER_RUN_ENVIRONMENTS, useFewerRunEnvironments } from "./at-once-tab.tsx";
import { ContextPolicyTab } from "./context-policy-tab.tsx";
import { useEngineCapsDrafts, type EngineCapsDrafts } from "./engine-caps-drafts.ts";
import { KeepingTab } from "./keeping-tab.tsx";
import {
  OFFICE_LIMITS_TAB_LABELS,
  OFFICE_LIMITS_TABS,
  openTabOf,
  tabAfterKey,
  type OfficeLimitsTab,
} from "./office-limits-tabs.ts";
import { ServicesTab } from "./services-tab.tsx";
import { UsageTab } from "./usage-tab.tsx";

const PATH = "/settings/office-limits";

/**
 * Settings › Office limits: a tab each for what may run at once, Usage, the Context policy, what
 * each service gets, and how long things are kept; the open one in the address. Each tab's cards sit
 * beside what they limit now, where there is a figure to show. The Usage tab's drafts are kept here,
 * so they stay, and its tab is marked, while another tab is open.
 */
export function OfficeLimitsSection(): ReactNode {
  usePageHeading({ title: "Settings", crumb: "Office limits" });
  const search = useSearch({ from: PATH });
  const navigate = useNavigate();
  const tab = openTabOf(search);
  const caps = useEngineCapsDrafts();
  const fewer = useFewerRunEnvironments();
  const tabRow = useRef<HTMLDivElement>(null);
  // An arrow key moves the focus with the tab it opens, as a tab row does.
  const focusOpenTab = useRef(false);
  useEffect(() => {
    if (!focusOpenTab.current) return;
    focusOpenTab.current = false;
    const tabs = tabRow.current?.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs?.item(OFFICE_LIMITS_TABS.indexOf(tab))?.focus();
  }, [tab]);
  const open = (next: OfficeLimitsTab): void => {
    void navigate({ to: PATH, search: { tab: next }, replace: true });
  };
  const mark = (each: OfficeLimitsTab): string | undefined => {
    if (each === "at-once" && fewer !== undefined) return FEWER_RUN_ENVIRONMENTS;
    if (each === "usage" && caps.changed) return "Unsaved changes";
    return undefined;
  };
  return (
    <div className="office-limits">
      <div
        ref={tabRow}
        className="office-limits-tabs"
        onKeyDown={(event) => {
          const next = tabAfterKey(tab, event.key);
          if (next === undefined) return;
          event.preventDefault();
          focusOpenTab.current = true;
          open(next);
        }}
      >
        <Tabs
          tabs={OFFICE_LIMITS_TABS.map((each) => ({
            value: each,
            label: <TabLabel words={OFFICE_LIMITS_TAB_LABELS[each]} mark={mark(each)} />,
          }))}
          value={tab}
          onChange={(value) => {
            const picked = OFFICE_LIMITS_TABS.find((each) => each === value);
            if (picked) open(picked);
          }}
        />
      </div>
      <div role="tabpanel" aria-label={OFFICE_LIMITS_TAB_LABELS[tab]}>
        <OpenTab tab={tab} caps={caps} />
      </div>
    </div>
  );
}

/** A tab's name, with a dot while something on it needs a look; the dot's words on hover. */
function TabLabel({
  words,
  mark,
}: {
  readonly words: string;
  readonly mark: string | undefined;
}): ReactNode {
  return (
    <>
      {words}
      {mark !== undefined && <span className="office-limits-tab-dot" title={mark} />}
    </>
  );
}

function OpenTab({
  tab,
  caps,
}: {
  readonly tab: OfficeLimitsTab;
  readonly caps: EngineCapsDrafts;
}): ReactNode {
  switch (tab) {
    case "at-once":
      return <AtOnceTab />;
    case "usage":
      return <UsageTab caps={caps} />;
    case "context-policy":
      return <ContextPolicyTab />;
    case "services":
      return <ServicesTab />;
    case "keeping":
      return <KeepingTab />;
  }
}
