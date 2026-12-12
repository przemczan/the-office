import { useMutation } from "@tanstack/react-query";
import type {
  EngineCaps,
  EngineCapsChange,
  UsageMeasure,
  UsageSettings,
} from "@the-office/contracts";
import { Badge, Button, Card, Icon, Input } from "@the-office/ui";
import { useId, type ReactNode } from "react";
import { changeEngineCaps } from "../../../api/work.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import {
  capReadingOf,
  engineStandingOf,
  NO_USAGE_WINDOWS,
  NOT_READ_YET_WORDS,
  offNoteOf,
  type CapReading,
  type EngineUse,
} from "./usage-caps-words.ts";
import {
  CAP_MEASURES,
  capFieldProblem,
  capTextOf,
  withCapText,
  type CapKind,
  type CapsText,
} from "./usage-settings-draft.ts";
import { engineCapsSaveOf } from "./usage-settings-save.ts";

const CAP_FIELDS: Readonly<
  Record<CapKind, { readonly label: string; readonly prefix?: string; readonly suffix?: string }>
> = {
  fiveHour: { label: "5-hour window", suffix: "%" },
  sevenDay: { label: "7-day window", suffix: "%" },
  dailyTokens: { label: "Tokens a day", suffix: "tokens" },
  dailyDollars: { label: "Dollars a day", prefix: "$" },
};

const CHANGED_EDGE = { borderColor: "color-mix(in oklab, var(--accent) 55%, transparent)" };

/** One cap field's accessible name: "Personal: 5-hour window cap". */
export function capFieldLabel(engineName: string, kind: CapKind): string {
  return `${engineName}: ${CAP_FIELDS[kind].label} cap`;
}

/**
 * An engine's card on the Usage tab: its standing, its Window caps and Daily caps, each beside its
 * use now, and its own Save, shown while it has changes; Enter in a field saves them too. Save
 * sends only the cap kinds changed.
 */
export function EngineCapsCard({
  name,
  kind,
  drafted,
  saved,
  measures,
  use,
  onChange,
  onDiscard,
  onSaved,
}: {
  readonly name: string;
  /** Its engine type, under its name. */
  readonly kind: string | undefined;
  readonly drafted: CapsText;
  readonly saved: EngineCaps | undefined;
  /** The measures as saved: a cap whose measure isn't ticked holds no Start. */
  readonly measures: readonly UsageMeasure[];
  readonly use: EngineUse;
  readonly onChange: (caps: CapsText) => void;
  readonly onDiscard: () => void;
  readonly onSaved: (saved: UsageSettings) => void;
}): ReactNode {
  const headingId = useId();
  const showToast = useToast();
  const { changed, change } = engineCapsSaveOf(drafted, saved);
  const saving = useMutation({
    mutationFn: (sent: EngineCapsChange) => changeEngineCaps(drafted.engineId, sent),
    onSuccess: (result) => {
      onSaved(result);
      showToast(`${name}'s caps saved. The queue is weighed against the caps again.`);
    },
  });
  const save = (): void => {
    if (change !== undefined && !saving.isPending) saving.mutate(change);
  };
  const standing = engineStandingOf(drafted, use, measures);
  const row = (capKind: CapKind): ReactNode => (
    <CapRow
      key={capKind}
      kind={capKind}
      engineName={name}
      text={capTextOf(drafted, capKind)}
      reading={capReadingOf(capKind, drafted, use)}
      measureOn={measures.includes(CAP_MEASURES[capKind])}
      disabled={saving.isPending}
      onType={(text) => onChange(withCapText(drafted, capKind, text))}
      onEnter={() => {
        if (changed) save();
      }}
    />
  );
  return (
    <section
      className="engine-caps-card"
      aria-labelledby={headingId}
      data-changed={changed || undefined}
    >
      <Card
        // A card with unsaved changes stands out by its edge.
        style={changed ? CHANGED_EDGE : undefined}
        title={<span id={headingId}>{name}</span>}
        subtitle={kind}
        actions={
          <Badge tone={standing.tone} dot>
            {standing.words}
          </Badge>
        }
        footer={
          changed && (
            <div className="engine-caps-foot">
              <span className="engine-caps-state">Unsaved changes</span>
              <Button
                size="sm"
                variant="secondary"
                disabled={saving.isPending}
                onClick={() => {
                  saving.reset();
                  onDiscard();
                }}
              >
                Discard
              </Button>
              <Button
                size="sm"
                loading={saving.isPending}
                disabled={change === undefined}
                title={change === undefined ? "A cap's field says what to fix" : undefined}
                onClick={save}
              >
                Save
              </Button>
            </div>
          )
        }
      >
        <p className="engine-caps-group">Window caps</p>
        {drafted.windows ? (
          [row("fiveHour"), row("sevenDay")]
        ) : (
          <p className="engine-caps-no-windows">{NO_USAGE_WINDOWS}</p>
        )}
        <p className="engine-caps-group">Daily caps</p>
        {row("dailyTokens")}
        {row("dailyDollars")}
        {saving.error && (
          <div className="settings-banner">
            <RefusalAlert title={`${name}'s caps weren't saved`} error={saving.error} />
          </div>
        )}
      </Card>
    </section>
  );
}

function CapRow({
  kind,
  engineName,
  text,
  reading,
  measureOn,
  disabled,
  onType,
  onEnter,
}: {
  readonly kind: CapKind;
  readonly engineName: string;
  readonly text: string;
  readonly reading: CapReading;
  readonly measureOn: boolean;
  readonly disabled: boolean;
  readonly onType: (text: string) => void;
  readonly onEnter: () => void;
}): ReactNode {
  const field = CAP_FIELDS[kind];
  const problem = capFieldProblem(kind, text);
  const problemId = useId();
  return (
    <div className="cap-row" data-off={!measureOn || undefined}>
      <div className="cap-row-main">
        <div className="cap-row-top">
          <span className="cap-row-name">{field.label}</span>
          <UseText reading={reading} />
        </div>
        <UseBar reading={reading} />
      </div>
      <Input
        size="sm"
        inputMode="decimal"
        autoComplete="off"
        aria-label={capFieldLabel(engineName, kind)}
        placeholder="No cap"
        value={text}
        disabled={disabled}
        iconLeft={field.prefix}
        suffix={field.suffix}
        aria-invalid={problem !== undefined}
        aria-describedby={problem === undefined ? undefined : problemId}
        // As a Proxy port's field: its problem shows across the row, under the field and its use.
        style={problem === undefined ? undefined : { borderColor: "var(--danger)" }}
        onChange={(event) => onType(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          onEnter();
        }}
      />
      {problem !== undefined && (
        <p className="cap-row-problem" id={problemId}>
          {problem}
        </p>
      )}
      {!measureOn && (
        <p className="cap-row-off">
          <Icon name="circle-pause" size={12} />
          {offNoteOf(kind)}
        </p>
      )}
    </div>
  );
}

function UseText({ reading }: { readonly reading: CapReading }): ReactNode {
  switch (reading.kind) {
    case "none":
    case "waiting":
      return null;
    case "unread":
      return <span className="cap-use">{NOT_READ_YET_WORDS}</span>;
    case "read":
      return (
        <span className="cap-use" data-level={reading.level}>
          <b>{reading.used}</b>
          {reading.rest}
        </span>
      );
  }
}

/** The use as a bar, with the cap's mark on a window; striped while the windows aren't read. */
function UseBar({ reading }: { readonly reading: CapReading }): ReactNode {
  if (reading.kind === "unread")
    return <div className="cap-bar" data-unread="" aria-hidden="true" />;
  if (reading.kind !== "read" || reading.share === null) return null;
  return (
    <div className="cap-bar" data-level={reading.level} aria-hidden="true">
      <i style={{ width: `${reading.share}%` }} />
      {reading.mark !== null && <em style={{ left: `${reading.mark}%` }} />}
    </div>
  );
}
