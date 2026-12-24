import { useMutation } from "@tanstack/react-query";
import {
  TEXT_TO_HIDE_MIN_LENGTH,
  type InstalledApp,
  type NewTextToHide,
} from "@the-office/contracts";
import { Button, Icon, Input } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  addTextToHide,
  removeTextToHide,
  useTakeAnsweredInstalledApp,
} from "../../../api/installed-apps.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { ProjectBlock } from "../project-block.tsx";
import { Chip } from "./command-editor.tsx";

/** The app's Texts to hide, by name alone: a value is never shown again. */
export function TextsToHideCard({ app }: { readonly app: InstalledApp }): ReactNode {
  const [adding, setAdding] = useState(false);
  const takeAnswered = useTakeAnsweredInstalledApp();
  const showToast = useToast();
  const removing = useMutation({
    mutationFn: ({ id }: InstalledApp["textsToHide"][number]) => removeTextToHide(app.id, id),
    onSuccess: async (saved, { name }) => {
      showToast(`${name} was removed.`);
      await takeAnswered(saved);
    },
  });
  return (
    <ProjectBlock
      icon="eye-off"
      title="Texts to hide"
      note="Values hidden in every output of this app. Once added, a value is never shown again, only its name."
    >
      <div className="installed-app-stack">
        {app.textsToHide.length === 0 ? (
          <p className="installed-app-quiet">
            None yet. Known secrets and what looks like one are hidden all the same.
          </p>
        ) : (
          <ul className="installed-app-chips" aria-label="Texts to hide">
            {app.textsToHide.map((text) => (
              <Chip
                key={text.id}
                removeLabel={`Remove ${text.name}`}
                disabled={removing.isPending}
                onRemove={() => removing.mutate(text)}
              >
                {text.name}
              </Chip>
            ))}
          </ul>
        )}
        {removing.error && <RefusalAlert title="Nothing was removed" error={removing.error} />}
        {adding ? (
          <NewText app={app} onDone={() => setAdding(false)} />
        ) : (
          <div className="installed-app-buttons">
            <Button
              size="sm"
              variant="secondary"
              iconLeft={<Icon name="plus" size={14} />}
              onClick={() => setAdding(true)}
            >
              Add a text
            </Button>
          </div>
        )}
      </div>
    </ProjectBlock>
  );
}

function NewText({
  app,
  onDone,
}: {
  readonly app: InstalledApp;
  readonly onDone: () => void;
}): ReactNode {
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const takeAnswered = useTakeAnsweredInstalledApp();
  const showToast = useToast();
  const adding = useMutation({
    mutationFn: (given: NewTextToHide) => addTextToHide(app.id, given),
    onSuccess: async (saved, given) => {
      onDone();
      showToast(`${given.name} is hidden from now on.`);
      await takeAnswered(saved);
    },
  });
  const short = value.trim().length < TEXT_TO_HIDE_MIN_LENGTH;
  return (
    <div className="installed-app-stack">
      <div className="installed-app-fields">
        <Input
          label="Name"
          maxLength={100}
          value={name}
          onChange={({ target }) => setName(target.value)}
        />
        <Input
          label="Value"
          type="password"
          autoComplete="off"
          hint={`At least ${TEXT_TO_HIDE_MIN_LENGTH} characters. It is never shown again.`}
          value={value}
          onChange={({ target }) => setValue(target.value)}
        />
      </div>
      {adding.error && <RefusalAlert title="The text wasn't added" error={adding.error} />}
      <div className="installed-app-buttons">
        <Button
          size="sm"
          loading={adding.isPending}
          disabled={name.trim() === "" || short}
          onClick={() => adding.mutate({ name: name.trim(), value })}
        >
          Add it
        </Button>
        <Button size="sm" variant="ghost" disabled={adding.isPending} onClick={onDone}>
          Discard
        </Button>
      </div>
    </div>
  );
}
