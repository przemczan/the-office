import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  AGENT_PERMISSION_LABELS,
  agentPermissionSchema,
  INSTALLED_APP_LEVELS,
  levelOf,
  permissionsOfLevel,
  type InstalledApp,
  type InstalledAppPermissions,
  type InstalledAppPermissionsChange,
  type Role,
  type RunKind,
} from "@the-office/contracts";
import {
  Alert,
  Button,
  Card,
  DataTable,
  Icon,
  RadioList,
  SegmentedControl,
  usePhone,
} from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import {
  changeInstalledAppPermissions,
  useTakeAnsweredInstalledApp,
} from "../../../api/installed-apps.ts";
import { roleQueries } from "../../../api/people.ts";
import { PersonAvatar } from "../../../shell/person-avatar.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { FULL_ACCESS_ANCHOR } from "./full-access-cards.tsx";
import { FullAccessOffDialog, TurnOnFullAccessDialog } from "./full-access-dialogs.tsx";
import { useOpenInstalledApp } from "./installed-app-context.ts";
import { RUN_KINDS } from "./installed-app-words.ts";
import { callOutcomeOf, samePermissions, type CallOutcomeShown } from "./permission-words.ts";
import { SavedMeanwhileNote } from "./saved-meanwhile-note.tsx";

const SETTINGS = agentPermissionSchema.options.map((value) => ({
  value,
  label: AGENT_PERMISSION_LABELS[value],
}));

const OPERATION_LINES: Readonly<Record<RunKind, string>> = {
  status: "Version and health",
  logs: "They can hold personal data, and go to the Agent's engine",
  restart: "The app is away for a moment",
  "back-up": "Adds a backup on the Server",
  update: "Backs up first on Production; skipping that always asks you",
  "any-command": "Anything on the whole Server, as root. Also turned on on the Server",
};

type FullAccessConfirmation = NonNullable<InstalledAppPermissionsChange["fullAccessConfirmation"]>;

/** Settings not saved yet, and what was saved when the first of them was changed. */
interface Draft {
  readonly savedAtFirst: InstalledAppPermissions;
  readonly permissions: InstalledAppPermissions;
}

/** What Agents may do on the app, and what each person ends up with as the rows stand. */
export function InstalledAppPermissionsTab(): ReactNode {
  const app = useOpenInstalledApp();
  const [draft, setDraft] = useState<Draft>();
  // Full access's removal command, once a save turned it off.
  const [turnedOff, setTurnedOff] = useState<string>();
  // Changed back, saved, or saved the same by someone else: the rows follow what is saved again.
  if (draft !== undefined && samePermissions(draft.permissions, app.permissions)) {
    setDraft(undefined);
  }
  const permissions = draft?.permissions ?? app.permissions;
  return (
    <>
      <PermissionsCard
        app={app}
        draft={draft}
        change={(next) =>
          setDraft({ savedAtFirst: draft?.savedAtFirst ?? app.permissions, permissions: next })
        }
        discard={() => setDraft(undefined)}
        onFullAccessOff={setTurnedOff}
      />
      <EndsUpWithCard permissions={permissions} />
      {turnedOff !== undefined && (
        <FullAccessOffDialog
          serverName={app.server.name}
          removalCommand={turnedOff}
          onClose={() => setTurnedOff(undefined)}
        />
      )}
    </>
  );
}

function PermissionsCard({
  app,
  draft,
  change,
  discard,
  onFullAccessOff,
}: {
  readonly app: InstalledApp;
  readonly draft: Draft | undefined;
  readonly change: (permissions: InstalledAppPermissions) => void;
  readonly discard: () => void;
  readonly onFullAccessOff: (removalCommand: string) => void;
}): ReactNode {
  const permissions = draft?.permissions ?? app.permissions;
  const levels = useId();
  const takeAnswered = useTakeAnsweredInstalledApp();
  const showToast = useToast();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const saving = useMutation({
    mutationFn: (fullAccessConfirmation?: FullAccessConfirmation) =>
      changeInstalledAppPermissions(app.id, { permissions, fullAccessConfirmation }),
    // As the save is sent: the event it causes can show the app turned off before it is answered.
    onMutate: () => ({ wasOff: app.fullAccess === "off" }),
    onSuccess: async (saved, confirmation, { wasOff }) => {
      setConfirming(false);
      showToast("Permissions saved.");
      const turnedOff = !wasOff && saved.fullAccess === "off";
      if (turnedOff && saved.fullAccessRemovalCommand !== null) {
        onFullAccessOff(saved.fullAccessRemovalCommand);
      }
      await takeAnswered(saved);
      // Its other half: the command to run on the Server.
      if (confirmation !== undefined) {
        await navigate({
          to: "/projects/$projectId/installed-apps/$installedAppId/server-setup",
          params: { projectId: app.projectId, installedAppId: app.id },
          hash: FULL_ACCESS_ANCHOR,
        });
      }
    },
  });
  const turnsFullAccessOn = app.fullAccess === "off" && permissions["any-command"] !== "off";
  const level = levelOf(permissions);
  const unsaved = draft !== undefined;
  return (
    <Card
      padding="none"
      title={
        <span className="project-block-title">
          <Icon name="shield" size={15} strokeWidth={1.6} />
          What Agents may do on {app.name}
        </span>
      }
    >
      {/* A save in flight sends the rows as they are, so they hold still until it is answered. */}
      <fieldset className="installed-app-permissions" disabled={saving.isPending}>
        <div className="installed-app-levels">
          <RadioList
            label="Level"
            name={levels}
            options={INSTALLED_APP_LEVELS.map(({ key, name, explanation }) => ({
              value: key,
              label: (
                <span className="installed-app-choice">
                  <b>{name}</b>
                  <small>{explanation}</small>
                </span>
              ),
            }))}
            value={level?.key ?? ""}
            onChange={(key) => {
              const picked = INSTALLED_APP_LEVELS.find((one) => one.key === key);
              if (picked) change(permissionsOfLevel(picked));
            }}
          />
          {level === undefined && (
            <Alert title="Custom">These settings fit no level. They hold all the same.</Alert>
          )}
        </div>
        <ul className="installed-app-settings" aria-label="Settings">
          {RUN_KINDS.map(({ key, label, icon }) => (
            <li key={key}>
              <span className="installed-app-setting-name">
                <Icon name={icon} size={15} strokeWidth={1.6} />
                <span className="installed-app-choice">
                  <b>{label}</b>
                  <small>{OPERATION_LINES[key]}</small>
                </span>
              </span>
              <div className="installed-app-setting" role="group" aria-label={label}>
                <SegmentedControl
                  options={SETTINGS}
                  value={permissions[key]}
                  onChange={(value) =>
                    change({ ...permissions, [key]: agentPermissionSchema.parse(value) })
                  }
                />
              </div>
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="installed-app-permissions-foot">
        {unsaved && !samePermissions(draft.savedAtFirst, app.permissions) && (
          <SavedMeanwhileNote what="Permissions" />
        )}
        {saving.error && !confirming && (
          <RefusalAlert title="The permissions weren't saved" error={saving.error} />
        )}
        <div className="installed-app-buttons">
          <Button
            loading={saving.isPending}
            disabled={!unsaved}
            title={unsaved ? undefined : "No changes to save"}
            onClick={() => {
              if (turnsFullAccessOn) {
                saving.reset();
                setConfirming(true);
              } else saving.mutate(undefined);
            }}
          >
            Save
          </Button>
          <Button
            variant="ghost"
            disabled={!unsaved || saving.isPending}
            title={unsaved ? undefined : "No changes to discard"}
            onClick={() => {
              saving.reset();
              discard();
            }}
          >
            Discard
          </Button>
          <small>Only you can change these. No Agent can, or propose to.</small>
        </div>
      </div>
      {confirming && (
        <TurnOnFullAccessDialog
          app={app}
          anyCommand={permissions["any-command"]}
          turningOn={saving.isPending}
          error={saving.error}
          onTurnOn={(serverName) => saving.mutate({ serverName })}
          onClose={() => {
            saving.reset();
            setConfirming(false);
          }}
        />
      )}
    </Card>
  );
}

const OUTCOME_ICONS: Readonly<Record<CallOutcomeShown["kind"], string>> = {
  runs: "check",
  asks: "hand",
  refused: "minus",
};

/** Each person by the six settings: the app's setting and their Role card taken together. */
function EndsUpWithCard({
  permissions,
}: {
  readonly permissions: InstalledAppPermissions;
}): ReactNode {
  const { data: roles, error } = useQuery(roleQueries.list());
  const phone = usePhone();
  const people = roles?.filter(({ letGoAt }) => letGoAt === null) ?? [];
  return (
    <Card
      padding="none"
      title={
        <span className="project-block-title">
          <Icon name="users" size={15} strokeWidth={1.6} />
          What each person ends up with
        </span>
      }
      subtitle="The stricter of these settings and the person's Authority on their Role card."
    >
      {error && <RefusalAlert title="The people can't be read" error={error} />}
      {roles && (
        <div className="installed-app-ends-up">
          <DataTable
            narrow={phone ? "own-box" : "stacked-rows"}
            rowKey="key"
            rows={people}
            columns={[
              {
                key: "person",
                header: "Person",
                render: ({ key, card }: Role) => (
                  <span className="installed-app-person">
                    <PersonAvatar roleKey={key} name={card.name} size="sm" />
                    <span className="installed-app-choice">
                      <span>{card.name}</span>
                      <small>{card.title}</small>
                    </span>
                  </span>
                ),
              },
              ...RUN_KINDS.map(({ key: operation, label }) => ({
                key: operation,
                header: label,
                render: (person: Role) => (
                  <Outcome outcome={callOutcomeOf(person, operation, permissions, people)} />
                ),
              })),
            ]}
          />
        </div>
      )}
    </Card>
  );
}

function Outcome({ outcome: { kind, label } }: { readonly outcome: CallOutcomeShown }): ReactNode {
  return (
    <span className={`installed-app-outcome is-${kind}`}>
      <Icon name={OUTCOME_ICONS[kind]} size={12} />
      {label}
    </span>
  );
}
