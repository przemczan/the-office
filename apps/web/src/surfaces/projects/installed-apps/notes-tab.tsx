import { useMutation } from "@tanstack/react-query";
import { NOTES_LIMIT, type InstalledApp } from "@the-office/contracts";
import { Alert, Button, Icon, Textarea } from "@the-office/ui";
import { useRef, useState, type ReactNode } from "react";
import {
  changeInstalledAppNotes,
  useTakeAnsweredInstalledApp,
} from "../../../api/installed-apps.ts";
import { MarkdownDocument } from "../../../shell/markdown-text.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { momentWords } from "../../../shell/time.ts";
import { useToast } from "../../../shell/toasts.tsx";
import { useUserName } from "../../../shell/use-user-name.ts";
import { ProjectBlock } from "../project-block.tsx";
import { useOpenInstalledApp } from "./installed-app-context.ts";
import { OpenProposals } from "./open-proposals.tsx";
import { SavedMeanwhileNote } from "./saved-meanwhile-note.tsx";

/** What Agents read before they look for anything on the app, rendered until it is edited. */
export function InstalledAppNotesTab(): ReactNode {
  const app = useOpenInstalledApp();
  const [editing, setEditing] = useState(false);
  const userName = useUserName();
  const { text, changedAt, changedBy } = app.notes;
  return (
    <>
      <OpenProposals app={app} action="propose_installed_app_notes" />
      <ProjectBlock
        icon="notebook-text"
        title="Notes"
        actions={
          !editing && (
            <Button
              size="sm"
              variant="ghost"
              iconLeft={<Icon name="pencil" size={14} />}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
          )
        }
        note="Agents read these before they look for anything on this app. Notes never allow anything: only Permissions do."
      >
        <div className="installed-app-stack">
          {editing ? (
            <NotesEditor app={app} onDone={() => setEditing(false)} />
          ) : text === "" ? (
            <p className="installed-app-quiet">
              No Notes yet. Edit them to write the paths, useful commands and quirks of this app.
            </p>
          ) : (
            <div className="installed-app-notes">
              <MarkdownDocument text={text} />
            </div>
          )}
          {changedAt !== null && (
            <p className="installed-app-quiet">
              Last changed {changedBy && `by ${userName(changedBy, "you")}, `}
              {momentWords(changedAt)}
            </p>
          )}
        </div>
      </ProjectBlock>
    </>
  );
}

function NotesEditor({
  app,
  onDone,
}: {
  readonly app: InstalledApp;
  readonly onDone: () => void;
}): ReactNode {
  const [first] = useState(app.notes.text);
  const [text, setText] = useState(first);
  const [secretOnLine, setSecretOnLine] = useState<number>();
  const field = useRef<HTMLDivElement>(null);
  const takeAnswered = useTakeAnsweredInstalledApp();
  const showToast = useToast();
  const saving = useMutation({
    mutationFn: (evenWithSecret: boolean) => changeInstalledAppNotes(app.id, text, evenWithSecret),
    onSuccess: async (answer) => {
      if (!answer.saved) {
        setSecretOnLine(answer.secretOnLine);
        return;
      }
      onDone();
      showToast("Notes saved.");
      await takeAnswered(answer.app);
    },
  });
  const goBackTo = (line: number): void => {
    setSecretOnLine(undefined);
    const textarea = field.current?.querySelector("textarea");
    if (!textarea) return;
    const before = text.split("\n").slice(0, line - 1);
    const from = before.reduce((length, { length: own }) => length + own + 1, 0);
    textarea.focus();
    textarea.setSelectionRange(from, from + (text.split("\n")[line - 1]?.length ?? 0));
  };
  return (
    <div ref={field} className="installed-app-stack">
      <Textarea
        aria-label="Notes"
        rows={12}
        maxLength={NOTES_LIMIT}
        hint="Don't put passwords, tokens or keys here. Agents read these Notes, and they go to the Agent's engine."
        value={text}
        onChange={({ target }) => {
          setText(target.value);
          setSecretOnLine(undefined);
        }}
      />
      {app.notes.text !== first && <SavedMeanwhileNote what="Notes" />}
      {saving.error && <RefusalAlert title="The Notes weren't saved" error={saving.error} />}
      {secretOnLine !== undefined ? (
        <>
          <Alert tone="warning" title={`Line ${secretOnLine} looks like a secret`}>
            Agents and their engine would read it. Say where it is kept instead.
          </Alert>
          <div className="installed-app-buttons">
            <Button onClick={() => goBackTo(secretOnLine)}>Go back to it</Button>
            <Button variant="ghost" loading={saving.isPending} onClick={() => saving.mutate(true)}>
              Save it all the same
            </Button>
          </div>
        </>
      ) : (
        <div className="installed-app-buttons">
          <Button
            loading={saving.isPending}
            disabled={text === app.notes.text}
            title={text === app.notes.text ? "No changes to save" : undefined}
            onClick={() => saving.mutate(false)}
          >
            Save
          </Button>
          <Button variant="ghost" disabled={saving.isPending} onClick={onDone}>
            Discard
          </Button>
        </div>
      )}
    </div>
  );
}
