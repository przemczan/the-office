import { DECLARATION_DEFAULTS, type Declaration } from "../../domain/declaration.js";
import type { DoneBy, ShelfTool } from "../../domain/shelf-tool.js";
import type { StoredDeclaration } from "./shelf-tools.schema.js";
import type { ToolRow } from "./stored-data.js";

/** The columns a change of the tool writes; those of its saved data change apart. */
type ToolColumns = Omit<ToolRow, "dataFormat" | "dataRevision" | "dataChangedAt">;

export function rowOf({ switchedOff, removed, ...columns }: ShelfTool): ToolColumns {
  return {
    ...columns,
    switchedOffBy: switchedOff?.by ?? null,
    switchedOffAt: switchedOff?.at ?? null,
    removedBy: removed?.by ?? null,
    removedAt: removed?.at ?? null,
  };
}

export function toolOf({
  switchedOffBy,
  switchedOffAt,
  removedBy,
  removedAt,
  dataFormat: _dataFormat,
  dataRevision: _dataRevision,
  dataChangedAt: _dataChangedAt,
  ...columns
}: ToolRow): ShelfTool {
  return {
    ...columns,
    switchedOff: doneBy(switchedOffBy, switchedOffAt),
    removed: doneBy(removedBy, removedAt),
  };
}

export function declarationOf(stored: StoredDeclaration): Declaration {
  return { ...DECLARATION_DEFAULTS, ...stored };
}

function doneBy(by: DoneBy["by"] | null, at: Date | null): DoneBy | null {
  return by === null || at === null ? null : { by, at };
}
