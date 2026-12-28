import { useMutation } from "@tanstack/react-query";
import type { InstalledApp } from "@the-office/contracts";
import { Badge, Button, Dialog, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  checkInstalledAppSetup,
  readInstalledApp,
  replaceInstalledAppKey,
  useTakeAnsweredInstalledApp,
} from "../../../api/installed-apps.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { momentWords } from "../../../shell/time.ts";
import { useToast } from "../../../shell/toasts.tsx";
import { useUserName } from "../../../shell/use-user-name.ts";
import { ProjectBlock } from "../project-block.tsx";
import { CommandBox } from "./command-box.tsx";
import { FullAccessCards } from "./full-access-cards.tsx";
import { useOpenInstalledApp } from "./installed-app-context.ts";
import { isNew, needsSetup, setupBadge } from "./installed-app-words.ts";
import { useHeldConnection } from "./use-readings.ts";

/** The setup command and its check, and the app's own key. */
export function InstalledAppServerSetupTab(): ReactNode {
  const app = useOpenInstalledApp();
  return (
    <>
      <SetupCard app={app} />
      <KeyCard app={app} />
      <FullAccessCards app={app} />
    </>
  );
}

function SetupCard({ app }: { readonly app: InstalledApp }): ReactNode {
  const { server, setup } = app;
  const { tone, label } = setupBadge(setup);
  const held = useHeldConnection(app);
  const takeAnswered = useTakeAnsweredInstalledApp();
  const showToast = useToast();
  const checking = useMutation({
    mutationFn: async () => {
      const checked = await checkInstalledAppSetup(app.id);
      const readable =
        checked.commands.status !== null &&
        checked.setup.state !== "not-set-up" &&
        !checked.setup.outOfDate.includes("status");
      // The first status, so a new app shows its version and health right after its setup; one
      // that fails says why under Get it running.
      if (isNew(checked) && readable) {
        await readInstalledApp(app.id, "status", false).catch(() => undefined);
      }
      return checked;
    },
    onSuccess: async (checked) => {
      await takeAnswered(checked);
      showToast(`${setupBadge(checked.setup).label}.`);
    },
  });
  return (
    <ProjectBlock icon="terminal" title={`The setup on ${server.name}`}>
      <div className="installed-app-stack">
        <div className="installed-app-facts">
          <Badge size="sm" tone={tone}>
            {label}
          </Badge>
          <small>
            {setup.checkedAt === null ? "Never checked" : `Checked ${momentWords(setup.checkedAt)}`}
          </small>
        </div>
        <p className="installed-app-prose">
          Paste this on {server.name}, as root or from your own account there with sudo. It makes a
          restricted account for this app, with a key that can start these commands and nothing
          else. It holds no secret and downloads nothing. Running it again is safe.
        </p>
        <p className="installed-app-prose">
          {server.name} needs sudo when a command runs as root, even if you sign in as root. Without
          it, the setup changes nothing and says how to install it.
        </p>
        {checking.error && <RefusalAlert title="The setup wasn't checked" error={checking.error} />}
        <CommandBox
          label="Setup command"
          command={app.setupCommand}
          copyLabel="Copy the setup command"
          copied={`Copied. Paste it on ${server.name}.`}
          primary={needsSetup(app)}
        >
          <Button
            variant="secondary"
            iconLeft={<Icon name="check" size={14} />}
            loading={checking.isPending}
            disabled={held !== undefined}
            title={held}
            onClick={() => checking.mutate()}
          >
            Check the setup
          </Button>
        </CommandBox>
      </div>
    </ProjectBlock>
  );
}

function KeyCard({ app }: { readonly app: InstalledApp }): ReactNode {
  const [asking, setAsking] = useState(false);
  const userName = useUserName();
  const { fingerprint, madeAt, madeBy } = app.key;
  return (
    <ProjectBlock
      icon="key-round"
      title="Key"
      note="This app's own key. The old one stops at once, and the setup is run again."
    >
      <div className="installed-app-stack">
        <dl className="installed-app-key">
          <dt>Account</dt>
          <dd>
            <code>{app.account}</code>
          </dd>
          <dt>Fingerprint</dt>
          <dd>
            <code>{fingerprint}</code>
          </dd>
          <dt>Made</dt>
          <dd>
            {momentWords(madeAt)}, by {userName(madeBy, "you")}
          </dd>
        </dl>
        <div className="installed-app-buttons">
          <Button
            variant="secondary"
            iconLeft={<Icon name="rotate-cw" size={14} />}
            onClick={() => setAsking(true)}
          >
            Make a new key
          </Button>
        </div>
      </div>
      {asking && <NewKeyDialog app={app} onClose={() => setAsking(false)} />}
    </ProjectBlock>
  );
}

function NewKeyDialog({
  app,
  onClose,
}: {
  readonly app: InstalledApp;
  readonly onClose: () => void;
}): ReactNode {
  const takeAnswered = useTakeAnsweredInstalledApp();
  const showToast = useToast();
  const making = useMutation({
    mutationFn: () => replaceInstalledAppKey(app.id),
    onSuccess: async (answered) => {
      onClose();
      showToast("A new key was made. Run the setup on the Server again.");
      await takeAnswered(answered);
    },
  });
  return (
    <Dialog
      size="small"
      title="Make a new key?"
      onClose={onClose}
      actions={
        <Button loading={making.isPending} onClick={() => making.mutate()}>
          Make a new key
        </Button>
      }
    >
      <div className="dialog-stack">
        {making.error && <RefusalAlert title="No new key was made" error={making.error} />}
        <p className="dialog-text">
          The old key stops at once, so nothing runs on {app.server.name} for {app.name} until you
          run the setup command there again.
        </p>
      </div>
    </Dialog>
  );
}
