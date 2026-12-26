import type { DataFormats, DataSize, SavedData, StoredValue } from "../domain/saved-data.js";
import type { ShelfTool } from "../domain/shelf-tool.js";

/** The tool a call is of, and how its data stands to the version open. */
export interface DataOfCall {
  readonly tool: ShelfTool;
  readonly formats: DataFormats;
  readonly revision: number;
}

export interface SavedValue {
  readonly json: string;
  readonly revision: number;
}

export interface ValuesReader {
  value(name: string): Promise<SavedValue | undefined>;
  /** The names that start so, in order. */
  names(startsWith: string): Promise<readonly string[]>;
  all(): Promise<readonly StoredValue[]>;
}

export interface ValuesWriter extends ValuesReader {
  size(): Promise<DataSize>;
  save(value: StoredValue): Promise<void>;
  delete(name: string): Promise<void>;
  /** Puts `values` in place of every value, in the shape `dataFormat`. */
  replaceAll(values: readonly StoredValue[], dataFormat: number): Promise<void>;
}

/**
 * The tools' saved values, each reached through its own tool alone. What `work` throws leaves the
 * data as it was; each answers undefined when there is no such tool.
 */
export abstract class SavedDataRepository {
  /** Runs `work` on the data as it is at one moment. */
  abstract read<Answer>(
    toolId: string,
    openVersion: number,
    work: (data: DataOfCall, values: ValuesReader) => Promise<Answer>,
  ): Promise<Answer | undefined>;

  /** Runs `work` with the tool held from everyone else meanwhile. */
  abstract change<Answer>(
    toolId: string,
    openVersion: number,
    work: (data: DataOfCall, values: ValuesWriter) => Promise<Answer>,
    at: Date,
  ): Promise<Answer | undefined>;

  /** How the data of a tool stands, with its copies; undefined when there is no such tool. */
  abstract saved(toolId: string): Promise<SavedData | undefined>;

  abstract valuesNow(toolId: string): Promise<readonly StoredValue[]>;

  /** A copy's values; undefined when the tool has no such copy. */
  abstract copyValues(toolId: string, copyId: string): Promise<readonly StoredValue[] | undefined>;

  abstract deleteCopiesTakenBefore(time: Date): Promise<void>;
}
