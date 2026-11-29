import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EngineEdit, EngineId, EngineSettings } from "@the-office/contracts";
import { Button, Card, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import {
  addEngine,
  changeEngine as sendEngineChange,
  changeEngineSettings,
  engineSettingsQuery,
  placeStandInEngine,
  removeStandInEngine,
} from "../../../api/engine.ts";
import { ENGINE_CASCADE, roleCardQueries } from "../../../api/people.ts";
import { projectQueries } from "../../../api/projects.ts";
import { usageSettingsQuery } from "../../../api/work.ts";
import { usePageHeading } from "../../../shell/page-heading.tsx";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { SettingsProblem } from "../settings-card-parts.tsx";
import { DefaultsCard } from "./defaults-card.tsx";
import { EngineDetail } from "./engine-detail.tsx";
import { EngineList } from "./engine-list.tsx";
import {
  draftedIdAt,
  engineAt,
  engineProblem,
  engineSelectionsOf,
  engineTabsOf,
  pricedModelsAt,
  saveHeldBy,
  shownSelection,
  withEngineChanged,
  withoutEngine,
  type EngineSelection,
  type EngineTab,
} from "./engine-list-words.ts";
import {
  draftChanged,
  draftedEngines,
  draftOf,
  NEW_API_ENDPOINT,
  newClaudeCodeEngine,
  newCodexEngine,
  newCopilotCliEngine,
  newGeminiCliEngine,
  officeDefaultChoicesOf,
  offeredModelKey,
  priceTextIn,
  savedApiEngines,
  standInsOf,
  windowStartAt,
  withOfficeDefaultType,
  withWindowStart,
  type EngineSettingsDraft,
} from "./engine-settings-draft.ts";
import {
  rebasedDraft,
  savedSteps,
  saveStepsOf,
  withoutAdded,
  type EngineSettingsSaveOutcome,
  type EngineSettingsStep,
} from "./engine-settings-save.ts";
import { RemoveEngineDialog } from "./remove-engine-dialog.tsx";
import { StandInEnginesCard } from "./stand-in-engines-card.tsx";
import { WindowStartFields } from "./window-start-fields.tsx";
import "./engines.css";

/**
 * Settings › Engines: the Defaults (the Office default and the Search endpoint) and the Stand-in
 * Engines above the list of engines beside the selected one's tabs, one draft whose Save sends each
 * engine and setting the user changed on its own.
 */
export function EnginesSection(): ReactNode {
  usePageHeading({ title: "Settings", crumb: "Engines" });
  const settings = useQuery(engineSettingsQuery());
  return (
    <>
      {settings.data && <EngineSettingsForm saved={settings.data} />}
      <SettingsProblem title="The engines' settings can't be read" error={settings.error} />
    </>
  );
}

function EngineSettingsForm({ saved }: { readonly saved: EngineSettings }): ReactNode {
  // The settings the draft was made from, so a read of another person's save keeps the user's own
  // changes and takes theirs everywhere else.
  const [form, setForm] = useState(() => ({ base: saved, draft: draftOf(saved) }));
  if (form.base !== saved) {
    setForm({ base: saved, draft: rebasedDraft(form.draft, form.base, saved) });
  }
  const { draft } = form;
  const setDraft = (next: EngineSettingsDraft): void => setForm({ base: saved, draft: next });
  // An engine added since the last Save has no id yet, so the selection is its place in the draft.
  const [selection, setSelection] = useState<EngineSelection | undefined>();
  const [tab, setTab] = useState<EngineTab>("settings");
  const dirty = draftChanged(draft, saved);
  const toSave = saveStepsOf(draft, saved);
  const held = toSave === undefined ? saveHeldBy(draft, saved) : undefined;
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [removing, setRemoving] = useState<EngineId | undefined>();
  const takeSaved = async (
    result: EngineSettings,
    nextDraft: EngineSettingsDraft = draftOf(result),
  ): Promise<void> => {
    queryClient.setQueryData(engineSettingsQuery().queryKey, result);
    setForm({ base: result, draft: nextDraft });
    // The Role card offers each engine's models and says what the Office default gives; the
    // Usage card has caps for each engine.
    await Promise.all([
      queryClient.invalidateQueries(roleCardQueries.options()),
      queryClient.invalidateQueries({ queryKey: ENGINE_CASCADE }),
      queryClient.invalidateQueries(usageSettingsQuery()),
    ]);
  };
  const saving = useMutation({
    mutationFn: (steps: readonly EngineSettingsStep[]) => savedSteps(steps, sendStep),
    onSuccess: async ({ saved: result, added, error }: EngineSettingsSaveOutcome) => {
      if (result === undefined) return;
      if (error === undefined) {
        await takeSaved(result);
        showToast("Engines saved. Sessions started from now on use them.");
        return;
      }
      // What was sent before the refusal is saved; the rest stays drafted.
      await takeSaved(result, rebasedDraft(withoutAdded(draft, added), saved, result));
    },
  });
  const saveError = saving.data?.error;
  const takeRemoval = async (left: EngineSettings): Promise<void> => {
    // The removal moved Project levels too; people's settings name engine types, so they stay.
    await Promise.all([takeSaved(left), queryClient.invalidateQueries(projectQueries.list())]);
    showToast("Engine removed. What named it moved to the replacement.");
  };

  // A removal or a Discard may take the selected engine away: its neighbour shows instead.
  const shown = shownSelection(draft, selection);
  const engine = shown && engineAt(draft, shown);
  const shownTab = engine && engineTabsOf(engine.kind).includes(tab) ? tab : "settings";
  const select = (next: EngineSelection, nextTab: EngineTab = tab): void => {
    setSelection(next);
    setTab(nextTab);
  };
  const changeEngine = (at: EngineSelection, edit: EngineEdit): void =>
    setDraft(withEngineChanged(draft, at, edit));
  // A saved engine is removed by its dialog, which moves what names it.
  const removeEngine = (at: EngineSelection, edit: EngineEdit): void => {
    if (edit.id !== undefined) {
      setRemoving(edit.id);
      return;
    }
    setDraft(withoutEngine(draft, at));
  };
  const drafted = draftedEngines(draft, saved);
  const standIns = standInsOf(draft);
  return (
    <>
      <DefaultsCard
        officeDefault={draft.officeDefault}
        choices={officeDefaultChoicesOf(draft)}
        searchEndpoint={draft.searchEndpoint}
        changeOfficeDefault={(officeDefault) => setDraft({ ...draft, officeDefault })}
        changeOfficeDefaultType={(engineType) => setDraft(withOfficeDefaultType(draft, engineType))}
        changeSearchEndpoint={(searchEndpoint) => setDraft({ ...draft, searchEndpoint })}
      />
      <StandInEnginesCard
        listed={standIns.listed}
        addable={standIns.addable}
        askBeforeSwitchAbove={draft.askBeforeSwitchAbove}
        changeStandInEngines={(standInEngines) => setDraft({ ...draft, standInEngines })}
        changeAskBeforeSwitchAbove={(askBeforeSwitchAbove) =>
          setDraft({ ...draft, askBeforeSwitchAbove })
        }
      />
      <div className="settings-split">
        <EngineList
          rows={engineSelectionsOf(draft).flatMap((at) => {
            const listed = engineAt(draft, at);
            return listed
              ? [
                  {
                    selection: at,
                    engine: listed,
                    officeDefault:
                      listed.id !== undefined && listed.id === draft.officeDefault?.engineId,
                    problem: engineProblem(draft, saved, at),
                  },
                ]
              : [];
          })}
          shown={shown}
          select={(at) => select(at)}
          add={{
            "claude-code": () => {
              setDraft({
                ...draft,
                claudeCodeEngines: [...draft.claudeCodeEngines, newClaudeCodeEngine(saved)],
              });
              select({ kind: "claude-code", index: draft.claudeCodeEngines.length }, "settings");
            },
            codex: () => {
              setDraft({ ...draft, codexEngines: [...draft.codexEngines, newCodexEngine(saved)] });
              select({ kind: "codex", index: draft.codexEngines.length }, "settings");
            },
            "copilot-cli": () => {
              setDraft({
                ...draft,
                copilotCliEngines: [...draft.copilotCliEngines, newCopilotCliEngine()],
              });
              select({ kind: "copilot-cli", index: draft.copilotCliEngines.length }, "settings");
            },
            "gemini-cli": () => {
              setDraft({
                ...draft,
                geminiCliEngines: [...draft.geminiCliEngines, newGeminiCliEngine()],
              });
              select({ kind: "gemini-cli", index: draft.geminiCliEngines.length }, "settings");
            },
            "openai-compatible-api": () => {
              setDraft({ ...draft, apiEndpoints: [...draft.apiEndpoints, NEW_API_ENDPOINT] });
              select(
                { kind: "openai-compatible-api", index: draft.apiEndpoints.length },
                "settings",
              );
            },
          }}
        />
        <div className="library-detail">
          {shown && engine ? (
            <EngineDetail
              // Each engine starts on its own fields, never another's left in place.
              key={`${shown.kind}-${shown.index}`}
              engine={engine}
              tab={shownTab}
              selectTab={setTab}
              saved={saved}
              savedEndpoint={savedApiEngines(saved.engines).find(({ id }) => id === engine.id)}
              pricedModels={pricedModelsAt(draft, saved, shown)}
              draftedId={draftedIdAt(drafted, shown)}
              prices={{
                priceTextOf: (model) => priceTextIn(draft, model),
                change: (model, text) =>
                  setDraft({
                    ...draft,
                    modelPrices: { ...draft.modelPrices, [offeredModelKey(model)]: text },
                  }),
              }}
              windowStart={
                engine.id !== undefined && (
                  <EngineWindowStart
                    engineId={engine.id}
                    draft={draft}
                    saved={saved}
                    change={setDraft}
                  />
                )
              }
              change={(edit) => changeEngine(shown, edit)}
              remove={() => removeEngine(shown, engine)}
            />
          ) : (
            <Card>
              <p className="settings-note">
                No engine is listed, so no session starts. Add one with "Add an engine".
              </p>
            </Card>
          )}
        </div>
      </div>
      {saveError && <RefusalAlert title="The engines weren't saved" error={saveError} />}
      <div className="settings-actions">
        {held ? (
          <span className="settings-actions-state engine-save-held" role="status">
            <Icon name="triangle-alert" size={14} />
            {held.line}
            {held.selection && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => held.selection && select(held.selection, held.tab)}
              >
                Show it
              </Button>
            )}
          </span>
        ) : (
          <span className="settings-actions-state">{dirty ? "Unsaved changes" : "Saved"}</span>
        )}
        <Button variant="secondary" disabled={!dirty} onClick={() => setDraft(draftOf(saved))}>
          Discard
        </Button>
        <Button
          loading={saving.isPending}
          // The Save bar names the engine whose price holds it.
          disabled={!dirty || toSave === undefined}
          onClick={() => toSave && saving.mutate(toSave)}
        >
          Save
        </Button>
      </div>
      {removing !== undefined && (
        <RemoveEngineDialog
          engineId={removing}
          saved={saved}
          unsavedChanges={dirty}
          onRemoved={takeRemoval}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </>
  );
}

/** Sends one step of a Save, answering the settings saved. */
async function sendStep(step: EngineSettingsStep): Promise<EngineSettings> {
  switch (step.kind) {
    case "add":
      return (await addEngine(step.addition)).settings;
    case "change":
      return sendEngineChange(step.engineId, step.change);
    case "settings":
      return changeEngineSettings(step.changes);
    case "place-stand-in":
      return placeStandInEngine(step.engineId, step.after);
    case "remove-stand-in":
      return removeStandInEngine(step.engineId);
  }
}

/**
 * A saved engine's Window start while it has usage windows: the draft's settings, with its next
 * and last start as saved, so the event stream's refetch updates them and leaves the draft be.
 */
function EngineWindowStart({
  engineId,
  draft,
  saved,
  change,
}: {
  readonly engineId: EngineId;
  readonly draft: EngineSettingsDraft;
  readonly saved: EngineSettings;
  readonly change: (draft: EngineSettingsDraft) => void;
}): ReactNode {
  const windowStart = windowStartAt(draft, saved, engineId);
  const status = saved.windowStarts.find((each) => each.engineId === engineId);
  if (!windowStart || !status) return null;
  return (
    <WindowStartFields
      windowStart={windowStart}
      timeZone={saved.timeZone}
      nextStartAt={status.nextStartAt}
      last={status.last}
      change={(changed) => change(withWindowStart(draft, engineId, changed))}
    />
  );
}
