import type { SignedInDevice } from "../domain/signed-in-device.js";

/** A signed-in device with the name of its user, who isn't removed. */
export interface DeviceWithUserName {
  readonly device: SignedInDevice;
  readonly userName: string;
}

/** Where signed-in devices are kept, each by its token's hash. */
export abstract class SignedInDeviceRepository {
  /**
   * Adds the device while its user isn't removed, holding the user until it is saved, so a removal
   * at the same time either finds it or is found; says whether it was added.
   */
  abstract add(device: SignedInDevice): Promise<boolean>;

  /**
   * The device with this token's hash and its user's name, while the user isn't removed: one query,
   * as every request asks it, and always a fresh one, as another process may have signed it out.
   */
  abstract findByTokenHash(tokenHash: string): Promise<DeviceWithUserName | undefined>;

  /** The devices of these ids that are still kept, of users not removed. */
  abstract findAll(ids: readonly string[]): Promise<readonly SignedInDevice[]>;

  /** The user's devices, the most recently used first. */
  abstract listOf(userId: string): Promise<readonly SignedInDevice[]>;

  /** Writes its last use and expiry. */
  abstract saveLastSeen(device: SignedInDevice): Promise<void>;

  /** Forgets the user's device; says whether they had it. */
  abstract remove(userId: string, id: string): Promise<boolean>;

  /** Forgets every device of the user but `except`, and answers their ids. */
  abstract removeAllOf(userId: string, except?: string): Promise<readonly string[]>;
}
