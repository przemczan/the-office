import { recordPath, type InstalledApp, type Server } from "@the-office/contracts";
import { Button, Icon, IconButton } from "@the-office/ui";
import type { ReactNode } from "react";
import { useAskInChat } from "./chat/ask-in-chat.tsx";
import { draftMentioning } from "./conversation/thread-drafts.tsx";
import type { PickedMention } from "./mentions/mention-words.ts";
import { RefusalAlert } from "./refusal-alert.tsx";
import { useDutyHolder } from "./use-duty-holder.ts";

/** A Server as a message mentions it. */
export function mentionOfServer({ id, name }: Pick<Server, "id" | "name">): PickedMention {
  return { label: name, path: recordPath({ kind: "server", serverId: id }) };
}

/** An Installed app as a message mentions it. */
export function mentionOfInstalledApp({
  id,
  projectId,
  name,
}: Pick<InstalledApp, "id" | "projectId" | "name">): PickedMention {
  return {
    label: name,
    path: recordPath({ kind: "installed-app", projectId, installedAppId: id }),
  };
}

/**
 * Asks whoever holds Looks after Servers and Installed apps about a Server or an Installed app: a
 * new Thread of their chat, with it mentioned and nothing sent (spec §2.18). Nothing while nobody
 * with a chat holds the duty; the page says once that nobody does. `inRow` draws it as an icon.
 */
export function AskAboutServerButton({
  about,
  inRow = false,
}: {
  readonly about: PickedMention;
  readonly inRow?: boolean;
}): ReactNode {
  const { holder } = useDutyHolder("looks-after-servers");
  const { person, ask, asking, error } = useAskInChat(holder?.key);
  if (!person) return null;
  const askAboutIt = (): void => ask(draftMentioning(about));
  return (
    <>
      {inRow ? (
        <IconButton
          icon={<Icon name="message-circle" size={15} />}
          label={`Ask ${person.card.name} about ${about.label}`}
          disabled={asking}
          onClick={askAboutIt}
        />
      ) : (
        <Button
          variant="secondary"
          iconLeft={<Icon name="message-circle" size={15} />}
          loading={asking}
          onClick={askAboutIt}
        >
          Ask {person.card.name}
        </Button>
      )}
      {error && <RefusalAlert title="No new Thread" error={error} />}
    </>
  );
}
