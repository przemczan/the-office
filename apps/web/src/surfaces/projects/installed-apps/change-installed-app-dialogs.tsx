import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  INSTALLED_APP_NAME_LIMIT,
  type InstalledApp,
  type InstalledAppChange,
  type InstalledAppMark,
  type Project,
} from "@the-office/contracts";
import { Button, Dialog, Input } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  changeInstalledApp,
  INSTALLED_APPS,
  removeInstalledApp,
  useTakeAnsweredInstalledApp,
} from "../../../api/installed-apps.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { MarkField } from "./add-installed-app-dialog.tsx";
import { CommandBox } from "./command-box.tsx";
import { FullAccessRemoval } from "./full-access-dialogs.tsx";

/** "Change <app>": its name, and Production or Test. */
export function ChangeInstalledAppDialog({
  app,
  onClose,
}: {
  readonly app: InstalledApp;
  readonly onClose: () => void;
}): ReactNode {
  // Left untouched, a field follows the app, so a save keeps what someone else saved meanwhile.
  const [typedName, setTypedName] = useState<string>();
  const [pickedMark, setPickedMark] = useState<InstalledAppMark>();
  const name = typedName ?? app.name;
  const mark = pickedMark ?? app.mark;
  const takeAnswered = useTakeAnsweredInstalledApp();
  const showToast = useToast();
  const saving = useMutation({
    mutationFn: (given: InstalledAppChange) => changeInstalledApp(app.id, given),
    onSuccess: async (saved) => {
      onClose();
      await takeAnswered(saved);
      showToast(`${saved.name} was saved.`);
    },
  });
  const changed = name.trim() !== app.name || mark !== app.mark;
  return (
    <Dialog
      size="medium"
      title={`Change ${app.name}`}
      unsavedChanges={changed}
      onClose={onClose}
      actions={
        <Button
          loading={saving.isPending}
          disabled={!changed || name.trim() === ""}
          onClick={() => saving.mutate({ name: name.trim(), mark })}
        >
          Save
        </Button>
      }
    >
      <div className="dialog-stack">
        {saving.error && <RefusalAlert title={`${app.name} wasn't saved`} error={saving.error} />}
        <Input
          label="Name"
          maxLength={INSTALLED_APP_NAME_LIMIT}
          value={name}
          onChange={({ target }) => setTypedName(target.value)}
        />
        <MarkField mark={mark} change={setPickedMark} />
      </div>
    </Dialog>
  );
}

/** "Remove <app>?": what The Office forgets, and the command that clears the Server. */
export function RemoveInstalledAppDialog({
  project,
  app,
  onClose,
}: {
  readonly project: Project;
  readonly app: InstalledApp;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const showToast = useToast();
  const removing = useMutation({
    mutationFn: () => removeInstalledApp(app.id),
    onSuccess: async () => {
      // Left first, so the page never says the Project has no such app.
      onClose();
      await navigate({
        to: "/projects/$projectId/installed-apps",
        params: { projectId: project.id },
      });
      await queryClient.invalidateQueries({ queryKey: INSTALLED_APPS });
      showToast(`${app.name} was removed.`);
    },
  });
  return (
    <Dialog
      size="medium"
      title={`Remove ${app.name}?`}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={removing.isPending} onClick={() => removing.mutate()}>
          Remove
        </Button>
      }
    >
      <div className="dialog-stack">
        {removing.error && (
          <RefusalAlert title={`${app.name} can't be removed`} error={removing.error} />
        )}
        <p className="dialog-text">
          The Office forgets its commands, Notes and permissions, and deletes its key at once.{" "}
          {project.name} itself keeps running on the Server. The record stays.
        </p>
        <p className="dialog-text">
          This clears its account from {app.server.name}. Run it there, as root or from your own
          account with sudo:
        </p>
        <CommandBox
          label="Removal command"
          command={app.removalCommand}
          copyLabel="Copy the removal command"
          copied={`Copied. Paste it on ${app.server.name}.`}
        />
        {app.fullAccessRemovalCommand !== null && (
          <>
            <p className="dialog-text">And this clears the account of its Full access:</p>
            <FullAccessRemoval
              serverName={app.server.name}
              command={app.fullAccessRemovalCommand}
            />
          </>
        )}
      </div>
    </Dialog>
  );
}
