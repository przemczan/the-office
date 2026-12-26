import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Role } from "@the-office/contracts";
import { Button, Icon, Popover } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { notificationQueries } from "../../api/notifications.ts";
import { officeUpdateQueries } from "../../api/office-updates.ts";
import { useEventStreamStatus, useWebAppUpdated } from "../../api/event-stream-provider.tsx";
import { roleQueries } from "../../api/people.ts";
import { PersonAvatar } from "../person-avatar.tsx";
import { momentWords } from "../time.ts";
import { personOf } from "./notification-words.ts";
import {
  officeMessageKey,
  officeMessages,
  officeMessageWords,
  type OfficeMessage,
  type OfficeMessageList as Messages,
} from "./office-messages.ts";
import {
  askForDesktopPermission,
  desktopPermission,
  type DesktopPermission,
} from "./desktop-channel.ts";

/**
 * What The Office tells the user now: the web reconnecting, The Office updated since the page
 * opened until it is reloaded, the Office's own Notifications until they clear, an Office update
 * or restart while one is scheduled, and the desktop ask until the user answers, after which the
 * browser keeps the answer. None while there is nothing to tell.
 */
export function useOfficeMessages():
  | {
      readonly messages: Messages;
      readonly roles: readonly Role[] | undefined;
      readonly onAskForDesktop: () => void;
    }
  | undefined {
  const reconnecting = useEventStreamStatus() === "reconnecting";
  const updated = useWebAppUpdated();
  const notifications = useQuery(notificationQueries.open()).data ?? [];
  const roles = useQuery(roleQueries.list()).data;
  const scheduled = useQuery(officeUpdateQueries.officeUpdate()).data?.scheduled;
  const [permission, setPermission] = useState<DesktopPermission>(desktopPermission);
  const messages = officeMessages({
    reconnecting,
    updated,
    notifications,
    scheduled: scheduled && { kind: scheduled.kind, waitingFor: scheduled.busy.length },
    desktopAsk: permission === "default",
  });
  if (!messages) return undefined;
  return {
    messages,
    roles,
    onAskForDesktop: () => void askForDesktopPermission().then(setPermission),
  };
}

/**
 * The status strip's one slot for what The Office tells the user, of a fixed width at its right
 * end so a long message never moves a figure: the first message by its short line, with who says
 * it and when, and "+N" for the rest. A press lists them all, each whole with its action.
 */
export function OfficeMessages({
  messages,
  roles,
  onAskForDesktop,
}: {
  readonly messages: Messages;
  readonly roles: readonly Role[] | undefined;
  readonly onAskForDesktop: () => void;
}): ReactNode {
  const { first, more } = messages;
  const words = officeMessageWords(first);
  return (
    <Popover
      label={`Office Notifications: ${words.shortLine}${more > 0 ? `, ${more} more` : ""}`}
      triggerClassName={`shell-strip-slot tone-${words.tone}${first.kind === "reconnecting" ? " pulse" : ""}`}
      trigger={
        <>
          <span className="shell-strip-slot-icon">
            <Icon name={words.icon} size={16} />
          </span>
          <span className="shell-strip-slot-text">
            <span className="shell-strip-slot-short">{words.shortLine}</span>
            <MessageMeta message={first} roles={roles} />
          </span>
          <span className="shell-strip-slot-end">
            {more > 0 && <span className="shell-strip-slot-count">+{more}</span>}
            <Icon name="chevron-down" size={12} />
          </span>
        </>
      }
    >
      <OfficeMessageList messages={messages} roles={roles} onAskForDesktop={onAskForDesktop} />
    </Popover>
  );
}

/** Every message whole with its action, as the slot's list and the phone's figures sheet show them. */
export function OfficeMessageList({
  messages,
  roles,
  onAskForDesktop,
}: {
  readonly messages: Messages;
  readonly roles: readonly Role[] | undefined;
  readonly onAskForDesktop: () => void;
}): ReactNode {
  const { all } = messages;
  return (
    <div className="shell-office-messages">
      <p className="popover-head">
        Office Notifications <span className="shell-strip-faint">· {all.length}</span>
      </p>
      <ul>
        {all.map((message) => (
          <MessageItem
            key={officeMessageKey(message)}
            message={message}
            roles={roles}
            onAskForDesktop={onAskForDesktop}
          />
        ))}
      </ul>
    </div>
  );
}

function MessageItem({
  message,
  roles,
  onAskForDesktop,
}: {
  readonly message: OfficeMessage;
  readonly roles: readonly Role[] | undefined;
  readonly onAskForDesktop: () => void;
}): ReactNode {
  const { line, tone, icon } = officeMessageWords(message);
  return (
    <li className={`tone-${tone}`}>
      <span className="shell-strip-slot-icon">
        <Icon name={icon} size={16} />
      </span>
      <div>
        <p>{line}</p>
        <MessageMeta message={message} roles={roles} />
        <MessageAction message={message} onAskForDesktop={onAskForDesktop} />
      </div>
    </li>
  );
}

/** Who says it and when, "Pam · 13:05", or the time alone while nobody is the Office Manager. */
function MessageMeta({
  message,
  roles,
}: {
  readonly message: OfficeMessage;
  readonly roles: readonly Role[] | undefined;
}): ReactNode {
  if (message.kind !== "notification") {
    const { detail } = officeMessageWords(message);
    return detail && <span className="shell-strip-slot-meta">{detail}</span>;
  }
  const person = personOf(message.notification, roles);
  const at = momentWords(message.notification.raisedAt);
  return (
    <span className="shell-strip-slot-meta">
      {person && (
        <>
          <PersonAvatar roleKey={person.roleKey} name={person.name} size="xs" />
          {person.name} ·{" "}
        </>
      )}
      {at}
    </span>
  );
}

function MessageAction({
  message,
  onAskForDesktop,
}: {
  readonly message: OfficeMessage;
  readonly onAskForDesktop: () => void;
}): ReactNode {
  const opensUpdates =
    message.kind === "update-scheduled" ||
    message.kind === "restart-scheduled" ||
    (message.kind === "notification" && message.notification.pointsTo.kind === "office-update");
  if (opensUpdates) {
    return (
      <p className="shell-office-message-action">
        <Link to="/settings/updates">Open Settings › Updates</Link>
      </p>
    );
  }
  const pointsTo = message.kind === "notification" ? message.notification.pointsTo : undefined;
  if (pointsTo?.kind === "files-space") {
    return (
      <p className="shell-office-message-action">
        <Link to="/files-spaces/$filesSpaceId" params={{ filesSpaceId: pointsTo.filesSpaceId }}>
          Open the Files space
        </Link>
      </p>
    );
  }
  if (pointsTo?.kind === "shelf-tool") {
    return (
      <p className="shell-office-message-action">
        <Link to="/tools/$toolId/record" params={{ toolId: pointsTo.toolId }}>
          Open the tool
        </Link>
      </p>
    );
  }
  if (message.kind === "updated") {
    return (
      <p className="shell-office-message-action">
        <Button size="sm" onClick={() => window.location.reload()}>
          Reload the page
        </Button>
      </p>
    );
  }
  if (message.kind === "desktop-ask") {
    return (
      <p className="shell-office-message-action">
        <Button size="sm" onClick={onAskForDesktop}>
          Turn on desktop notifications
        </Button>
      </p>
    );
  }
  return null;
}
