import type { CredentialField } from "./files-space-records.js";
import { FilesSpaceStorageFailure } from "./files-space-storage-failure.js";
import type { StorageCredential, StorageCredentials } from "./storage-credential.js";
import { StorageFailure } from "./storage-failure.js";

/** How each credential is named in its placeholder. */
const FIELD_WORDS: Readonly<Record<CredentialField, string>> = {
  secretAccessKey: "secret access key",
  password: "password",
};

/** A credential to hide, with the Files space and field it is shown by. */
export interface CredentialShown {
  readonly filesSpaceName: string;
  readonly field: CredentialField;
  readonly credential: StorageCredential;
}

/**
 * Hides storage credentials in text (spec §2.17, "Storage credentials"): each value shows as
 * `[secret <Files space name> <field>]`, however short it is. Where two values overlap, the longer
 * one is hidden; the text is read once, so a placeholder is never searched again.
 */
export class CredentialMask {
  static readonly NONE = new CredentialMask([]);

  private readonly shown: readonly CredentialShown[];

  private constructor(shown: readonly CredentialShown[]) {
    this.shown = shown.toSorted((one, other) => other.credential.length - one.credential.length);
  }

  /** Masks every credential given. */
  static ofEvery(shown: readonly CredentialShown[]): CredentialMask {
    return shown.length === 0 ? CredentialMask.NONE : new CredentialMask(shown);
  }

  /** Masks one Files space's credentials. */
  static of(filesSpaceName: string, credentials: StorageCredentials): CredentialMask {
    return CredentialMask.ofEvery(
      (Object.entries(credentials) as [CredentialField, StorageCredential | undefined][]).flatMap(
        ([field, credential]) =>
          credential === undefined ? [] : [{ filesSpaceName, field, credential }],
      ),
    );
  }

  mask(text: string): string {
    if (this.shown.length === 0) return text;
    const hidden: { start: number; end: number; placeholder: string }[] = [];
    for (const { filesSpaceName, field, credential } of this.shown) {
      for (const start of credential.foundIn(text)) {
        const end = start + credential.length;
        if (hidden.some((taken) => start < taken.end && taken.start < end)) continue;
        hidden.push({
          start,
          end,
          placeholder: `[secret ${filesSpaceName} ${FIELD_WORDS[field]}]`,
        });
      }
    }
    if (hidden.length === 0) return text;
    let masked = "";
    let from = 0;
    for (const { start, end, placeholder } of hidden.toSorted(
      (one, other) => one.start - other.start,
    )) {
      masked += text.slice(from, start) + placeholder;
      from = end;
    }
    return masked + text.slice(from);
  }

  /**
   * The error with its credentials hidden, before it becomes a refusal, an Unreachable error, an
   * event, a log line, a span or an HTTP answer: a storage failure made again with its message
   * masked, any other error's message, stack and cause masked in place.
   */
  maskedError(error: unknown): unknown {
    if (this.shown.length === 0) return error;
    if (error instanceof FilesSpaceStorageFailure) {
      return new FilesSpaceStorageFailure(
        error.filesSpaceId,
        error.filesSpaceName,
        new StorageFailure(error.kind, this.mask(error.storageMessage), error.credentialsRefused),
      );
    }
    if (error instanceof StorageFailure) {
      return new StorageFailure(
        error.kind,
        this.mask(error.storageMessage),
        error.credentialsRefused,
      );
    }
    if (error instanceof Error) {
      error.message = this.mask(error.message);
      if (error.stack !== undefined) error.stack = this.mask(error.stack);
      if (error.cause !== undefined) error.cause = this.maskedError(error.cause);
    }
    return error;
  }
}
