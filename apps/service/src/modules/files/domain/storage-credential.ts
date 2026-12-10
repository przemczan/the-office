import { inspect } from "node:util";
import type { CredentialField } from "./files-space-records.js";

/** What a storage credential reads as wherever it is printed, logged or serialised. */
const HIDDEN = "[a storage credential]";

/**
 * A storage's credential: an S3-compatible provider's secret access key or an SMB share's
 * password (spec §2.17, "Storage credentials"). It is never sent back, so it reads as hidden
 * everywhere but `reveal`, which only the storage factory calls as it opens a storage, and the
 * repository as it saves one; a mask finds it in text without revealing it.
 */
export class StorageCredential {
  readonly #value: string;

  private constructor(value: string) {
    this.#value = value;
  }

  /** The credential given; an empty one is no credential, so a save keeps the one set. */
  static of(value: string): StorageCredential | undefined {
    return value === "" ? undefined : new StorageCredential(value);
  }

  /** How long the value is, so a mask hides a longer one first. */
  get length(): number {
    return this.#value.length;
  }

  /** Where the value starts in `text`, each occurrence after the one before. */
  foundIn(text: string): number[] {
    const starts: number[] = [];
    for (let at = text.indexOf(this.#value); at !== -1;) {
      starts.push(at);
      at = text.indexOf(this.#value, at + this.#value.length);
    }
    return starts;
  }

  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return HIDDEN;
  }

  toJSON(): string {
    return HIDDEN;
  }

  [inspect.custom](): string {
    return HIDDEN;
  }
}

/** A storage's credentials by field, as the storage factory hands them to its adapter. */
export type StorageCredentials = Readonly<Partial<Record<CredentialField, StorageCredential>>>;

/** The fields set among `credentials`. */
export function credentialsSetOf(credentials: StorageCredentials): CredentialField[] {
  return (Object.keys(credentials) as CredentialField[]).filter(
    (field) => credentials[field] !== undefined,
  );
}
