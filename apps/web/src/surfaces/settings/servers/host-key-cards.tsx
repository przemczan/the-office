import { useMutation } from "@tanstack/react-query";
import type { ConfirmedServerHostKey, Server, ServerHostKey } from "@the-office/contracts";
import { Button, Card, Icon, IconButton } from "@the-office/ui";
import type { ReactNode } from "react";
import { confirmServerHostKey, useTakeAnsweredServer } from "../../../api/servers.ts";
import { useCopyText } from "../../../shell/copy-text.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { dayOf } from "../../../shell/time.ts";
import { useToast } from "../../../shell/toasts.tsx";
import { useUserName } from "../../../shell/use-user-name.ts";
import { SettingsCardTitle } from "../settings-card-parts.tsx";

/** Confirms exactly the fingerprint shown: the service refuses it once another key has come. */
function useConfirmHostKey(server: Server, hostKey: ServerHostKey) {
  const takeAnswered = useTakeAnsweredServer();
  const showToast = useToast();
  return useMutation({
    mutationFn: () => confirmServerHostKey(server.id, hostKey.fingerprint),
    onSuccess: async (answered) => {
      await takeAnswered(answered);
      showToast("Host key confirmed.");
    },
  });
}

/** "Is this your Server?": the first host key read, which the user compares with the Server's own. */
export function ConfirmHostKeyCard({
  server,
  hostKey,
  theyDiffer,
}: {
  readonly server: Server;
  readonly hostKey: ServerHostKey;
  readonly theyDiffer: () => void;
}): ReactNode {
  const confirming = useConfirmHostKey(server, hostKey);
  return (
    <Card
      title={<SettingsCardTitle icon="key-round">Is this your Server?</SettingsCardTitle>}
      footer="Nothing signs in to it until you confirm."
    >
      <div className="server-card-body">
        <p className="settings-note">
          It answered with this host key. Compare it with what the Server itself says, so nobody
          stands in between.
        </p>
        <Fingerprint label="It answered with" hostKey={hostKey} />
        <FingerprintCommand command={hostKey.fingerprintCommand} />
        {confirming.error && (
          <RefusalAlert title="The host key wasn't confirmed" error={confirming.error} />
        )}
        <div className="server-buttons">
          <Button loading={confirming.isPending} onClick={() => confirming.mutate()}>
            They are the same
          </Button>
          <Button variant="secondary" disabled={confirming.isPending} onClick={theyDiffer}>
            They differ
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** "Its host key changed": the confirmed host key beside the one it answers with now. */
export function HostKeyChangedCard({
  server,
  confirmed,
  hostKey,
}: {
  readonly server: Server;
  readonly confirmed: ConfirmedServerHostKey;
  readonly hostKey: ServerHostKey;
}): ReactNode {
  const confirming = useConfirmHostKey(server, hostKey);
  const confirmedWords = useConfirmedWords();
  return (
    <Card title={<SettingsCardTitle icon="triangle-alert">Its host key changed</SettingsCardTitle>}>
      <div className="server-card-body">
        <p className="settings-note">
          Nothing connects to {server.name} until you decide. A reinstalled system gets a new host
          key; so does another machine answering in its place.
        </p>
        <div className="server-fingerprints">
          <Fingerprint label={`Confirmed ${confirmedWords(confirmed)}`} hostKey={confirmed} />
          <Fingerprint label="It answers now with" hostKey={hostKey} />
        </div>
        <FingerprintCommand command={hostKey.fingerprintCommand} />
        {confirming.error && (
          <RefusalAlert title="The host key wasn't confirmed" error={confirming.error} />
        )}
        <div className="server-buttons">
          <Button
            variant="danger-ghost"
            style={{ borderColor: "var(--danger-border)" }}
            loading={confirming.isPending}
            onClick={() => confirming.mutate()}
          >
            Confirm the new host key
          </Button>
          <span className="settings-note">Not sure? Leave it: every app on it stays held.</span>
        </div>
      </div>
    </Card>
  );
}

/** "20 Dec, by you": when a host key was confirmed and by whom. */
export function useConfirmedWords(): (confirmed: ConfirmedServerHostKey) => string {
  const nameOf = useUserName();
  return ({ confirmedAt, confirmedBy }) =>
    `${dayOf(confirmedAt)}, by ${nameOf(confirmedBy, "you")}`;
}

function Fingerprint({
  label,
  hostKey,
}: {
  readonly label: string;
  readonly hostKey: ServerHostKey;
}): ReactNode {
  return (
    <div className="server-fingerprint" role="group" aria-label={label}>
      <span>{label}</span>
      <code>{hostKey.fingerprint}</code>
      <span>{hostKey.algorithm}</span>
    </div>
  );
}

function FingerprintCommand({ command }: { readonly command: string }): ReactNode {
  const copyText = useCopyText();
  return (
    <div className="server-command">
      <span className="server-command-label">On the Server, run</span>
      <div className="server-command-line">
        <code>{command}</code>
        <IconButton
          icon={<Icon name="copy" size={14} />}
          label="Copy the command"
          size="sm"
          onClick={() => copyText(command)}
        />
      </div>
    </div>
  );
}
