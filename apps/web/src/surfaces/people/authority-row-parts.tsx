import type {
  Authority,
  AuthorityCap,
  AuthorityGroup,
  AuthorityInEffect,
  AuthorityRow,
  AuthoritySetting,
  AuthorityValue,
  RoleCardOptions,
} from "@the-office/contracts";
import { Badge, Icon, PlainMark, Select } from "@the-office/ui";
import { useId, type ReactNode } from "react";
import {
  authorityChoiceOf,
  authorityChoices,
  authoritySettingLabel,
  authorityValueLabel,
  authorityValueOf,
  AUTHORITY_VALUE_LABELS,
  AUTHORITY_VALUE_WORDS,
  CAP_REASONS,
  cappedNote,
  caretakerDefaultWords,
  ENFORCEMENT_LABELS,
  ownAndOthersOf,
  placesSettingOf,
  presetDefaultWords,
  roleTitlesOf,
  sameAuthoritySetting,
  settingOf,
  type RoleTitles,
} from "../../shell/role-card-words.ts";

/**
 * The card's Authority with one row set to `setting`, or dropped when it is left out or stands at
 * the preset's default: the card keeps only the rows the user set. A Caretaker's row set to its
 * default's value is kept, as a row left at its default may offer fewer tools (spec §2.2).
 */
export function withAuthorityRow(
  authority: Authority,
  group: AuthorityGroup,
  setting: AuthoritySetting | undefined,
  defaults: AuthorityInEffect,
  caretaker: boolean,
): Authority {
  const rest = Object.fromEntries(Object.entries(authority).filter(([key]) => key !== group));
  const atDefault =
    setting === undefined || (!caretaker && sameAuthoritySetting(setting, defaults[group]));
  return atDefault ? rest : { ...rest, [group]: setting };
}

/** Whether the row's setting is two values (own and others', or in the work's places and elsewhere). */
export function pairedRow(row: AuthorityRow): boolean {
  return row.ownAndOthers || row.placesAndElsewhere;
}

/** Whether a Consult in the setting names a Role nobody fills, so it asks the user meanwhile. */
export function asksYouUntilHired(
  setting: AuthoritySetting,
  filledRoleKeys: ReadonlySet<string>,
): boolean {
  return ownAndOthersOf(setting).some(
    (value) => value.kind === "consult" && !filledRoleKeys.has(value.role),
  );
}

/**
 * A setting in words: plainly when set, muted as "Preset default (Never)" at the default, or
 * "Default (Allowed)" for the Caretaker.
 */
export function SettingText({
  setting,
  atDefault,
  caretaker,
  roleTitles,
}: {
  readonly setting: AuthoritySetting;
  readonly atDefault: boolean;
  readonly caretaker: boolean;
  readonly roleTitles: RoleTitles;
}): ReactNode {
  const words = authoritySettingLabel(setting, roleTitles);
  if (!atDefault) return words;
  return (
    <span className="role-card-muted">
      {caretaker ? caretakerDefaultWords(words) : presetDefaultWords(words)}
    </span>
  );
}

/** An info mark after a row's or area's name, whose words show on hover, focus and a press. */
export function AuthorityTip({ words }: { readonly words: string }): ReactNode {
  return (
    <PlainMark words={words} className="authority-tip">
      <Icon name="info" size={13} />
    </PlainMark>
  );
}

const VALUES_WORDS = (
  Object.keys(AUTHORITY_VALUE_LABELS) as (keyof typeof AUTHORITY_VALUE_LABELS)[]
)
  .map((kind) => `${AUTHORITY_VALUE_LABELS[kind]}: ${AUTHORITY_VALUE_WORDS[kind]}`)
  .join(" ");

/** The tip that explains the five values, beside the Authority group's description. */
export function AuthorityValuesTip(): ReactNode {
  return <AuthorityTip words={VALUES_WORDS} />;
}

/**
 * "Proposal, Ask me or Never only" ("Ask me or Never only" on the destructive row), naming its
 * reason, whose words show on hover and focus.
 */
export function CappedNote({ cap }: { readonly cap: AuthorityCap }): ReactNode {
  const reason = CAP_REASONS[cap];
  return (
    <span className="role-card-note">
      {cappedNote(cap)}:{" "}
      <PlainMark words={reason.words} className="role-card-cap-reason">
        {reason.name}
      </PlainMark>
    </span>
  );
}

/** A followed group's badge, with the Office tool that enforces it all the same. */
export function FollowedMark({ row }: { readonly row: AuthorityRow }): ReactNode {
  return (
    <span className="role-card-authority-followed">
      <Badge size="sm" tone="neutral">
        {ENFORCEMENT_LABELS.followed}
      </Badge>
      {row.enforcedOn && <span className="role-card-note">enforced on {row.enforcedOn}</span>}
    </span>
  );
}

/** The choice of the Caretaker's selects that puts the row back at its default. */
const DEFAULT_CHOICE = "default";

/**
 * The select of a row's values (Own and Others' on a record's row) for the setting it stands at,
 * with the caps and the Roles a Consult may name. With a `subject` (a person, where several share a
 * table) the labels are hidden and name them; `hint` goes under a single select. The Caretaker's
 * selects start with their default, a choice of its own beside the same value set; on a paired row
 * it is the whole row's, so both selects say so.
 */
export function AuthorityRowSelects({
  row,
  setting,
  defaultSetting,
  caretaker,
  consultable,
  subject,
  hint,
  onChange,
}: {
  readonly row: AuthorityRow;
  /** Undefined at the default. */
  readonly setting: AuthoritySetting | undefined;
  readonly defaultSetting: AuthoritySetting;
  readonly caretaker: boolean;
  readonly consultable: RoleCardOptions["knownRoles"];
  readonly subject?: string;
  readonly hint?: string;
  readonly onChange: (setting: AuthoritySetting | undefined) => void;
}): ReactNode {
  const [own, others] = ownAndOthersOf(setting ?? defaultSetting);
  const defaultWords = caretakerDefaultWords(
    authorityValueLabel(
      ownAndOthersOf(defaultSetting)[0],
      roleTitlesOf({ knownRoles: consultable }),
    ),
  );
  const defaultChoice = {
    value: DEFAULT_CHOICE,
    label: pairedRow(row) ? `${defaultWords} for both` : defaultWords,
  };
  const select = (label: string, value: AuthorityValue, pick: (picked: AuthorityValue) => void) => {
    const choices = authorityChoices(
      caretaker ? row.caretakerValues : row.values,
      consultable,
      value,
    );
    return (
      <ValueSelect
        label={label}
        subject={subject}
        hint={pairedRow(row) ? undefined : hint}
        choice={caretaker && setting === undefined ? DEFAULT_CHOICE : authorityChoiceOf(value)}
        choices={caretaker ? [defaultChoice, ...choices] : choices}
        onPick={(choice) =>
          choice === DEFAULT_CHOICE ? onChange(undefined) : pick(authorityValueOf(choice))
        }
      />
    );
  };
  if (row.placesAndElsewhere) {
    return (
      <div className="role-card-form-pair">
        {select("In the work's places", own, (picked) => onChange(placesSettingOf(picked, others)))}
        {select("Elsewhere", others, (picked) => onChange(placesSettingOf(own, picked)))}
      </div>
    );
  }
  if (!row.ownAndOthers) return select(row.label, own, (picked) => onChange(picked));
  return (
    <div className="role-card-form-pair">
      {select("Own", own, (picked) => onChange(settingOf(picked, others)))}
      {select("Others'", others, (picked) => onChange(settingOf(own, picked)))}
    </div>
  );
}

function ValueSelect({
  label,
  subject,
  hint,
  choice,
  choices,
  onPick,
}: {
  readonly label: string;
  readonly subject: string | undefined;
  readonly hint: string | undefined;
  readonly choice: string;
  readonly choices: { value: string; label: string }[];
  readonly onPick: (choice: string) => void;
}): ReactNode {
  const id = useId();
  const select = (shown: string | undefined) => (
    <Select
      id={id}
      label={shown}
      hint={hint}
      size={subject === undefined ? "md" : "sm"}
      value={choice}
      options={choices}
      onChange={onPick}
    />
  );
  if (subject === undefined) return select(label);
  return (
    <>
      <label htmlFor={id} className="visually-hidden">
        {`${label}, ${subject}`}
      </label>
      {select(undefined)}
    </>
  );
}
