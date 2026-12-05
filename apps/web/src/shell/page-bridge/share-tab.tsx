import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  sharedTabAccessSchema,
  type SharedTab,
  type SharedTabAccess,
  type Thread,
} from "@the-office/contracts";
import { Button, Icon, IconButton, Popover, RadioList, Sheet, usePhone } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import {
  shareThisTab,
  sharedTabQueries,
  stopSharingThisTab,
  type ThisTabsConnectionState,
} from "../../api/page-bridge.ts";
import { useChat } from "../chat/use-chat.tsx";
import { threadTitle } from "../conversation/thread-title.ts";
import { RefusalAlert } from "../refusal-alert.tsx";
import { redactedRoute } from "./redaction.ts";
import "./page-bridge.css";
import { useThisTabsConnectionState, useThisTabsShare } from "./use-shared-tab.ts";

const SHARE_ACCESS_OPTIONS = [
  { value: "read", label: "Read" },
  { value: "read-and-write", label: "Read and operate" },
];

const CONSULTATION_WORDS = "A Consultation can't be shared";

/** What the button shows: the share's place relative to the Thread open in the chat. */
type ShareKind = "none" | "here" | "elsewhere";

/** How the tab is attached: its own socket's word, else what the service lists. */
function connectionOf(
  share: SharedTab,
  own: ThisTabsConnectionState | undefined,
): ThisTabsConnectionState {
  return own ?? (share.state === "open" ? "connected" : "reconnecting");
}

/**
 * The chat input row's "Share this tab" (spec 2.16): shares this tab with the Thread open in the
 * chat, shows the share and stops it. A popover over the button, a sheet on a phone. The tab's
 * socket is kept by the shell (`useSharedTabConnection`), so it holds while the drawer is closed.
 */
export function ShareThisTabButton({
  thread,
  personName,
}: {
  readonly thread: Thread;
  readonly personName: string;
}): ReactNode {
  const share = useThisTabsShare();
  const own = useThisTabsConnectionState();
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  const kind: ShareKind = !share ? "none" : share.thread.id === thread.id ? "here" : "elsewhere";
  if (kind === "none" && thread.consultation !== null) {
    return (
      <IconButton
        icon={<Icon name="screen-share" size={16} />}
        label={CONSULTATION_WORDS}
        variant="ghost"
        disabled
      />
    );
  }
  const connection = share && connectionOf(share, own);
  const words =
    kind === "none"
      ? "Share this tab"
      : kind === "here"
        ? `Shared with ${share?.thread.title}`
        : "Shared with another Thread";
  const body = (
    <ShareBody
      kind={kind}
      share={share}
      connection={connection}
      thread={thread}
      personName={personName}
      onClose={() => setOpen(false)}
    />
  );
  const mark = share && <ShareMark kind={kind} operate={share.access === "read-and-write"} />;
  const tone = kind === "here" ? (connection === "reconnecting" ? " waiting" : " on") : "";
  const connecting = kind === "here" && connection === "connecting" ? " connecting" : "";
  const trigger = (
    <>
      <Icon name="screen-share" size={16} />
      {mark}
    </>
  );
  if (phone) {
    return (
      <>
        <button
          type="button"
          className={`share-tab-button${tone}${connecting}`}
          aria-label={words}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          {trigger}
        </button>
        <Sheet open={open} title="Share this tab" onClose={() => setOpen(false)}>
          {body}
        </Sheet>
      </>
    );
  }
  return (
    <Popover
      label="Share this tab"
      tooltip={words}
      trigger={trigger}
      triggerClassName={`share-tab-button${tone}${connecting}`}
      open={open}
      onOpenChange={setOpen}
    >
      {body}
    </Popover>
  );
}

/** The corner of the button: a dot for a read share, a pointer for operate access, hollow elsewhere. */
function ShareMark({
  kind,
  operate,
}: {
  readonly kind: ShareKind;
  readonly operate: boolean;
}): ReactNode {
  if (kind === "elsewhere") return <span className="share-tab-mark elsewhere" aria-hidden="true" />;
  return (
    <span className={operate ? "share-tab-mark operate" : "share-tab-mark"} aria-hidden="true">
      {operate && <Icon name="mouse-pointer-2" size={9} strokeWidth={2.5} />}
    </span>
  );
}

function ShareBody({
  kind,
  share,
  connection,
  thread,
  personName,
  onClose,
}: {
  readonly kind: ShareKind;
  readonly share: SharedTab | undefined;
  readonly connection: ThisTabsConnectionState | undefined;
  readonly thread: Thread;
  readonly personName: string;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const refreshShares = () =>
    queryClient.invalidateQueries({ queryKey: sharedTabQueries.list().queryKey });
  const stopping = useMutation({
    mutationFn: stopSharingThisTab,
    onSettled: refreshShares,
  });
  const stop = (
    <div className="share-tab-actions">
      <Button
        variant="danger"
        iconLeft={<Icon name="screen-share-off" size={14} />}
        disabled={stopping.isPending}
        onClick={() =>
          // Decided at the press: the share is forgotten at once, so `kind` changes before it ends.
          stopping.mutate(undefined, { onSuccess: kind === "here" ? onClose : undefined })
        }
      >
        Stop sharing
      </Button>
      {share?.access === "read-and-write" && <small>Stopping reloads the tab once.</small>}
    </div>
  );
  if (share && kind === "here") {
    return (
      <div className="share-tab-popup">
        <p className="share-tab-head">
          <span className={`share-tab-dot ${connection}`} />
          <b>Shared with {share.thread.title}</b>
        </p>
        <ShareFacts share={share} connection={connection ?? "connected"} />
        {stopping.error && <RefusalAlert title="The share wasn't stopped" error={stopping.error} />}
        {stop}
      </div>
    );
  }
  if (share) {
    return (
      <div className="share-tab-popup">
        <p className="share-tab-head">
          <span className="share-tab-dot elsewhere" />
          <b>Shared with another Thread</b>
        </p>
        <OtherThreadLink share={share} onClose={onClose} />
        <ShareFacts share={share} connection={connection ?? "connected"} />
        <p>
          {thread.consultation !== null
            ? `${CONSULTATION_WORDS}, so the tab can't move here.`
            : "A tab is shared with one Thread at a time."}{" "}
          {share.access === "read-and-write"
            ? "An operate share reloads the tab as it stops, so then press Share this tab again to share it here."
            : thread.consultation !== null
              ? ""
              : "Stop sharing it there to share it here."}
        </p>
        {stopping.error && <RefusalAlert title="The share wasn't stopped" error={stopping.error} />}
        {stop}
      </div>
    );
  }
  return <ShareForm thread={thread} personName={personName} />;
}

function ShareForm({
  thread,
  personName,
}: {
  readonly thread: Thread;
  readonly personName: string;
}): ReactNode {
  const [access, setAccess] = useState<SharedTabAccess>("read");
  const queryClient = useQueryClient();
  const groupName = useId();
  const sharing = useMutation({
    mutationFn: () => shareThisTab({ threadId: thread.id, access, route: redactedRoute(location) }),
    // The popup stays open: it shows the share as it connects.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sharedTabQueries.list().queryKey }),
  });
  return (
    <div className="share-tab-popup">
      <p className="share-tab-head">
        <Icon name="screen-share" size={14} />
        <b>Share this tab</b>
      </p>
      <p className="share-tab-sub">With this Thread: {threadTitle(thread, personName)}</p>
      <p className="share-tab-note">
        <Icon name="shield-check" size={14} />
        <span>
          {personName} can read this page: what it shows, its console, its network and its
          performance. Passwords and anything marked private are never sent.
        </span>
      </p>
      <RadioList
        label="Access"
        name={groupName}
        options={SHARE_ACCESS_OPTIONS.map((option) => ({
          ...option,
          ...(option.value === "read-and-write" && {
            detail: (
              <p>
                Operate lets {personName} click, type and run script on this tab as you, and the tab
                reloads to allow it. Only people whose card allows Operate the page can.
              </p>
            ),
          }),
        }))}
        value={access}
        onChange={(choice) => setAccess(sharedTabAccessSchema.parse(choice))}
      />
      {sharing.error && <RefusalAlert title="The tab wasn't shared" error={sharing.error} />}
      <div className="share-tab-actions">
        <Button
          variant="primary"
          iconLeft={<Icon name="screen-share" size={14} />}
          disabled={sharing.isPending}
          onClick={() => sharing.mutate()}
        >
          Share this tab
        </Button>
      </div>
    </div>
  );
}

function ShareFacts({
  share,
  connection,
}: {
  readonly share: SharedTab;
  readonly connection: ThisTabsConnectionState;
}): ReactNode {
  return (
    <dl className="share-tab-facts">
      <dt>Access</dt>
      <dd>
        {share.access === "read-and-write" ? (
          <>
            Read and operate <span className="share-tab-pill">Operate access on</span>
          </>
        ) : (
          "Read"
        )}
      </dd>
      <dt>Tab</dt>
      <dd>
        <span className={`share-tab-dot ${connection}`} />
        {CONNECTION_WORDS[connection]}
        {connection === "reconnecting" && (
          <small>The share ends if the tab isn't back within 30 seconds.</small>
        )}
      </dd>
      {share.route && (
        <>
          <dt>Page</dt>
          <dd>
            <code>{share.route}</code>
          </dd>
        </>
      )}
    </dl>
  );
}

const CONNECTION_WORDS: Readonly<Record<ThisTabsConnectionState, string>> = {
  connecting: "Connecting…",
  connected: "Connected",
  reconnecting: "Reconnecting…",
};

/** Opens the other Thread in the chat drawer; the share's path names the person and the Thread. */
function OtherThreadLink({
  share,
  onClose,
}: {
  readonly share: SharedTab;
  readonly onClose: () => void;
}): ReactNode {
  const chat = useChat();
  const query = new URL(share.thread.path, location.origin).searchParams;
  const roleKey = query.get("chat");
  return (
    <button
      type="button"
      className="share-tab-thread-link"
      disabled={roleKey === null}
      onClick={() => {
        if (roleKey === null) return;
        chat.open(roleKey, share.thread.id);
        onClose();
      }}
    >
      <Icon name="message-square" size={16} />
      <b>{share.thread.title}</b>
      <Icon name="arrow-up-right" size={14} />
    </button>
  );
}
