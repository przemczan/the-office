import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { EngineId, UsageSettings } from "@the-office/contracts";
import { useState } from "react";
import { usageSettingsQuery } from "../../../api/work.ts";
import { capsTextOf, type CapsText } from "./usage-settings-draft.ts";
import {
  draftsAfterSave,
  engineCapsSaveOf,
  rebasedDrafts,
  savedCapsOf,
} from "./usage-settings-save.ts";

/** Every engine's caps as drafted on the Usage tab, kept while another tab is open. */
export interface EngineCapsDrafts {
  /** The usage settings as last read; undefined until read. */
  readonly saved: UsageSettings | undefined;
  /** Each engine's caps as their fields read, in the settings' order. */
  readonly drafts: readonly CapsText[];
  /** Whether any engine's card has unsaved changes: the Usage tab is marked. */
  readonly changed: boolean;
  readonly change: (caps: CapsText) => void;
  readonly discard: (engineId: EngineId) => void;
  /** Once an engine's Save is answered: its caps as saved, the cache too. */
  readonly afterSave: (engineId: EngineId, saved: UsageSettings) => void;
}

interface Form {
  /** The settings the drafts were made from. */
  readonly base: UsageSettings;
  readonly drafts: readonly CapsText[];
}

/**
 * Every engine's drafted caps, rebased on each read of the usage settings: what the user changed
 * stays, everything else, another person's save among it, shows as read. Each engine saves on its
 * own, so a Save leaves every other engine's changes as they are.
 */
export function useEngineCapsDrafts(): EngineCapsDrafts {
  const queryClient = useQueryClient();
  const saved = useQuery(usageSettingsQuery()).data;
  const [form, setForm] = useState<Form>();
  let shown = form;
  if (saved !== undefined && form?.base !== saved) {
    shown = {
      base: saved,
      drafts: form ? rebasedDrafts(form.drafts, form.base, saved) : saved.caps.map(capsTextOf),
    };
    setForm(shown);
  }
  const drafts = shown?.drafts ?? [];
  const update = (next: (drafts: readonly CapsText[]) => readonly CapsText[]): void =>
    setForm((was) => was && { base: was.base, drafts: next(was.drafts) });
  return {
    saved,
    drafts,
    changed:
      saved !== undefined &&
      drafts.some((caps) => engineCapsSaveOf(caps, savedCapsOf(saved, caps.engineId)).changed),
    change: (caps) =>
      update((was) => was.map((each) => (each.engineId === caps.engineId ? caps : each))),
    discard: (engineId) =>
      update((was) =>
        was.map((each) => {
          const savedCaps =
            each.engineId === engineId && saved ? savedCapsOf(saved, engineId) : undefined;
          return savedCaps ? capsTextOf(savedCaps) : each;
        }),
      ),
    afterSave: (engineId, result) => {
      setForm((was) =>
        was
          ? { base: result, drafts: draftsAfterSave(was.drafts, was.base, result, engineId) }
          : { base: result, drafts: result.caps.map(capsTextOf) },
      );
      queryClient.setQueryData(usageSettingsQuery().queryKey, result);
    },
  };
}
