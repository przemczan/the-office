import { useMemo, type ReactNode } from "react";
import { PersonAvatar } from "../person-avatar.tsx";
import { useNotices } from "../toasts.tsx";
import { ToolMark } from "../tool-mark.tsx";
import type { NotificationChannel, ShownNotification } from "./notification-channel.ts";
import { OFFICE_TITLE } from "./notification-words.ts";
import { toolSpeakerWords } from "./tool-message-words.ts";

/**
 * The in-app channel's toast: the person with their avatar, a tool with its mark, or The Office with
 * none, then the line and what it is about, which open what the Notification points to, and the page
 * it links or Mute this tool, if any. The unread count in the title and favicon, and the strip, are
 * the channel's other parts.
 */
export function useInAppChannel(): NotificationChannel {
  const notices = useNotices();
  return useMemo(
    () => ({
      show: ({ id, person, tool, line, about, link, open }) =>
        notices.show({
          key: id,
          title: <Speaker person={person} tool={tool} />,
          description: (
            <>
              <button type="button" className="notice-open" onClick={open}>
                <span className="notice-line">{line}</span>
                {about && <span className="notice-about">{about}</span>}
              </button>
              {link && (
                <a className="notice-link" href={link.url} target="_blank" rel="noreferrer">
                  {link.label}
                </a>
              )}
              {tool && (
                <button
                  type="button"
                  className="notice-mute"
                  onClick={() => {
                    tool.mute();
                    notices.dismiss(id);
                  }}
                >
                  Mute this tool
                </button>
              )}
            </>
          ),
        }),
      clear: (id) => notices.dismiss(id),
    }),
    [notices],
  );
}

function Speaker({ person, tool }: Pick<ShownNotification, "person" | "tool">): ReactNode {
  return (
    <span className="notice-person">
      {tool && <ToolMark tool={tool.face} size="chip" />}
      {person && <PersonAvatar roleKey={person.roleKey} name={person.name} size="xs" />}
      {tool ? toolSpeakerWords(tool.face) : (person?.name ?? OFFICE_TITLE)}
    </span>
  );
}
