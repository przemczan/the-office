import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { sharedTabAccessSchema, type SharedTabAccess } from "@the-office/contracts";
import { Button, Dialog, IconButton, Icon, Input, RadioGroup } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  shareThisTab,
  sharedTabQueries,
  sharedTabThreadQueries,
  stopSharingThisTab,
  type ShareableThread,
} from "../../api/page-bridge.ts";
import { roleQueries } from "../../api/people.ts";
import { roleFirstName } from "../person-name.ts";
import { RefusalAlert } from "../refusal-alert.tsx";
import { redactedRoute } from "./redaction.ts";
import "./page-bridge.css";
import { useSharedTabConnection, useThisTabsShare, useThisTabsShareId } from "./use-shared-tab.ts";

/**
 * The top bar's page bridge (spec 2.16): "Share this tab" opens the picker of the user's chats and
 * Tasks' Threads; while this tab is shared, a badge names the Thread, links to it and stops it.
 * Also keeps the tab's socket open for its share.
 */
export function SharedTabControl(): ReactNode {
  useSharedTabConnection();
  const shareId = useThisTabsShareId();
  const share = useThisTabsShare();
  const [picking, setPicking] = useState(false);
  if (shareId !== undefined) return share ? <SharedBadge share={share} /> : null;
  return (
    <>
      <Button
        variant="ghost"
        className="share-tab-button"
        iconLeft={<Icon name="share-2" size={14} />}
        aria-label="Share this tab"
        onClick={() => setPicking(true)}
      >
        <span className="shell-top-words">Share this tab</span>
      </Button>
      {picking && <SharePicker onClose={() => setPicking(false)} />}
    </>
  );
}

const SHARE_ACCESS_OPTIONS = [
  { value: "read", label: "Read" },
  { value: "read-and-write", label: "Read and operate" },
];

function SharedBadge({
  share,
}: {
  readonly share: NonNullable<ReturnType<typeof useThisTabsShare>>;
}): ReactNode {
  const queryClient = useQueryClient();
  const stopping = useMutation({
    mutationFn: stopSharingThisTab,
    onSettled: () =>
      void queryClient.invalidateQueries({ queryKey: sharedTabQueries.list().queryKey }),
  });
  return (
    <span className="shared-tab-badge">
      <Icon name="share-2" size={14} />
      <Link to={share.thread.path}>Shared with {share.thread.title}</Link>
      {share.access === "read-and-write" && <span> · operate access on</span>}
      <IconButton
        size="sm"
        icon={<Icon name="x" size={14} />}
        label="Stop sharing"
        disabled={stopping.isPending}
        onClick={() => stopping.mutate()}
      />
    </span>
  );
}

function SharePicker({ onClose }: { readonly onClose: () => void }): ReactNode {
  const [search, setSearch] = useState("");
  const [access, setAccess] = useState<SharedTabAccess>("read");
  const roles = useQuery(roleQueries.list());
  const chatRoleKeys = (roles.data ?? [])
    .filter(({ letGoAt, card }) => letGoAt === null && card.capabilities.chat)
    .map(({ key }) => key);
  const threads = useQuery({
    ...sharedTabThreadQueries.shareable(chatRoleKeys),
    enabled: roles.data !== undefined,
  });
  const sharing = useMutation({
    mutationFn: (thread: ShareableThread) =>
      shareThisTab({ threadId: thread.id, access, route: redactedRoute(location) }),
    onSuccess: () => {
      void sharingDone();
      onClose();
    },
  });
  const queryClient = useQueryClient();
  const sharingDone = () =>
    queryClient.invalidateQueries({ queryKey: sharedTabQueries.list().queryKey });
  const wanted = search.trim().toLowerCase();
  const shown = (threads.data ?? []).filter((thread) =>
    [thread.title, thread.taskTitle, roleFirstName(thread.roleKey, roles.data)].some((text) =>
      (text ?? "").toLowerCase().includes(wanted),
    ),
  );
  return (
    <Dialog
      size="medium"
      title="Share this tab with a Thread"
      unsavedChanges={false}
      onClose={onClose}
    >
      <div className="share-tab-list">
        <p>
          The person in the Thread can read this page: what it shows, its console, its network and
          its performance. Passwords and anything marked private are never sent.
        </p>
        <RadioGroup
          value={access}
          options={SHARE_ACCESS_OPTIONS}
          onChange={(choice) => setAccess(sharedTabAccessSchema.parse(choice))}
        />
        {access === "read-and-write" && (
          <p>
            Operate lets the person click, type and run script on this tab as you, and the tab
            reloads to allow it. Only people whose card allows Operate the page can.
          </p>
        )}
        <Input
          type="search"
          size="sm"
          aria-label="Search the Threads"
          placeholder="Search by title, Task or person"
          iconLeft={<Icon name="search" size={14} />}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {sharing.error && <RefusalAlert title="The tab wasn't shared" error={sharing.error} />}
        {threads.error && <RefusalAlert title="The Threads weren't read" error={threads.error} />}
        {threads.data && shown.length === 0 && <p>No Thread matches.</p>}
        <ul className="share-tab-rows">
          {shown.map((thread) => (
            <li key={thread.id}>
              <button
                type="button"
                className="share-tab-row"
                disabled={sharing.isPending}
                onClick={() => sharing.mutate(thread)}
              >
                <span>{thread.title ?? `With ${roleFirstName(thread.roleKey, roles.data)}`}</span>
                <span className="share-tab-row-sub">
                  {thread.kind === "task" ? `Task: ${thread.taskTitle} · ` : "Chat · "}
                  {roleFirstName(thread.roleKey, roles.data)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
