import { FILES_SPACE_STORAGE_KINDS, type FilesSpace } from "@the-office/contracts";
import { Button, Checkbox, Field, Icon, Input, RadioList, SegmentedControl } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { STORAGE_KIND_ICONS } from "../../../shell/files-spaces/files-space-words.ts";
import {
  credentialSet,
  STORAGE_KIND_WORDS,
  type FilesSpaceDraft,
} from "./files-space-storage-draft.ts";
import { COMPOSE_FOLDER_HINT } from "./files-space-words.ts";

/**
 * The Storage card's fields (spec screens/settings.md, "Files spaces"): Name, the kind, and that
 * kind's fields. `saved` is the Files space as kept, undefined on the new form; `disabled` while it
 * is being copied.
 */
export function StorageFields({
  draft,
  saved,
  change,
  disabled = false,
}: {
  readonly draft: FilesSpaceDraft;
  readonly saved: FilesSpace | undefined;
  readonly change: (draft: FilesSpaceDraft) => void;
  readonly disabled?: boolean;
}): ReactNode {
  const set = credentialSet(draft, saved);
  const text = (
    label: string,
    key: "folder" | "endpoint" | "region" | "bucket" | "accessKeyId" | "server" | "share",
    extra: { readonly hint?: string; readonly placeholder?: string } = {},
  ): ReactNode => (
    <Input
      label={label}
      value={draft[key]}
      onChange={({ target: { value } }) => change({ ...draft, [key]: value })}
      inputStyle={{ fontFamily: "var(--font-mono)" }}
      autoComplete="off"
      {...extra}
    />
  );
  return (
    // A disabled fieldset disables every control in it, the kind's segments among them.
    <fieldset className="files-space-fields" disabled={disabled}>
      <Input
        label="Name"
        value={draft.name}
        onChange={({ target: { value } }) => change({ ...draft, name: value })}
        autoFocus={saved === undefined}
      />
      <Field label="Storage">
        <SegmentedControl
          size="sm"
          options={FILES_SPACE_STORAGE_KINDS.map((kind) => ({
            value: kind,
            label: STORAGE_KIND_WORDS[kind],
            icon: <Icon name={STORAGE_KIND_ICONS[kind]} size={14} />,
          }))}
          value={draft.kind}
          onChange={(value) => {
            const kind = FILES_SPACE_STORAGE_KINDS.find((each) => each === value);
            if (kind !== undefined) change({ ...draft, kind });
          }}
        />
      </Field>
      {draft.kind === "local-disk" && (
        <Field label="Folder" hint={COMPOSE_FOLDER_HINT}>
          <RadioList
            label="Folder"
            name={`files-space-folder-${saved?.id ?? "new"}`}
            value={draft.localFolder}
            disabled={disabled}
            onChange={(value) =>
              change({ ...draft, localFolder: value === "named" ? "named" : "default" })
            }
            options={[
              {
                value: "default",
                label: "A new folder in the Office data directory",
                aside: <code>{saved ? `files/${saved.id}/` : "files/<id>/"}</code>,
              },
              {
                value: "named",
                label: "A folder on this computer",
                detail: text("Absolute path", "folder", { placeholder: "/srv/files" }),
              },
            ]}
          />
        </Field>
      )}
      {draft.kind === "s3-compatible" && (
        <>
          {text("Endpoint", "endpoint", { hint: "Empty for AWS S3." })}
          <div className="files-space-field-pair">
            {text("Region", "region")}
            {text("Bucket", "bucket")}
          </div>
          <Checkbox
            label="Path-style addressing"
            checked={draft.pathStyle}
            disabled={disabled}
            onChange={(pathStyle) => change({ ...draft, pathStyle })}
          />
          {text("Access key id", "accessKeyId")}
          <CredentialField
            label="Secret access key"
            typed={draft.secretAccessKey}
            set={set}
            change={(secretAccessKey) => change({ ...draft, secretAccessKey })}
          />
          <RootFolderField
            draft={draft}
            change={change}
            hint="A key prefix; empty for the whole bucket."
          />
        </>
      )}
      {draft.kind === "smb" && (
        <>
          {text("Server", "server", { hint: "A host, with :port when not 445." })}
          {text("Share", "share")}
          <div className="files-space-field-pair">
            <Input
              label="Domain"
              value={draft.domain}
              onChange={({ target: { value } }) => change({ ...draft, domain: value })}
              autoComplete="off"
            />
            <Input
              label="User name"
              value={draft.userName}
              onChange={({ target: { value } }) => change({ ...draft, userName: value })}
              autoComplete="off"
            />
          </div>
          <CredentialField
            label="Password"
            typed={draft.password}
            set={set}
            change={(password) => change({ ...draft, password })}
          />
          <RootFolderField
            draft={draft}
            change={change}
            hint="A path in the share; empty for the whole share."
          />
        </>
      )}
    </fieldset>
  );
}

function RootFolderField({
  draft,
  change,
  hint,
}: {
  readonly draft: FilesSpaceDraft;
  readonly change: (draft: FilesSpaceDraft) => void;
  readonly hint: string;
}): ReactNode {
  return (
    <Input
      label="Root folder"
      hint={hint}
      value={draft.rootFolder}
      onChange={({ target: { value } }) => change({ ...draft, rootFolder: value })}
      inputStyle={{ fontFamily: "var(--font-mono)" }}
      autoComplete="off"
    />
  );
}

/**
 * A storage credential (spec §2.17, "Storage credentials"): never filled back. Once set it reads
 * "Set" with Change; typed empty, a save keeps the one set.
 */
export function CredentialField({
  label,
  typed,
  set,
  change,
}: {
  readonly label: string;
  /** What the user typed; undefined keeps the one set. */
  readonly typed: string | undefined;
  readonly set: boolean;
  readonly change: (typed: string | undefined) => void;
}): ReactNode {
  const [changing, setChanging] = useState(false);
  if (set && !changing && typed === undefined) {
    return (
      <Field label={label}>
        <span className="files-space-secret">
          <Icon name="lock" size={14} />
          <strong>Set</strong>
          <Button variant="ghost" size="sm" onClick={() => setChanging(true)}>
            Change
          </Button>
        </span>
      </Field>
    );
  }
  return (
    <Input
      label={label}
      type="password"
      autoComplete="new-password"
      value={typed ?? ""}
      onChange={({ target: { value } }) => change(value === "" ? undefined : value)}
      hint={set ? "Left empty, the one set is kept." : undefined}
      autoFocus={changing}
      suffix={
        set ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              change(undefined);
              setChanging(false);
            }}
          >
            Keep it
          </Button>
        ) : undefined
      }
    />
  );
}
