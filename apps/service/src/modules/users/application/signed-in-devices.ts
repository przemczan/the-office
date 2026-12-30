import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import {
  isSignedIn,
  seenAt,
  signedInDeviceOf,
  type SignedInDevice,
  type SignInRequest,
} from "../domain/signed-in-device.js";
import { SignedIn, SignedOut } from "../domain/user-events.js";
import { SignedInDeviceNotFound, UserIdNotFound } from "../domain/user-refused.js";
import {
  SignedInDeviceRepository,
  type DeviceWithUserName,
} from "../ports/signed-in-device-repository.js";
import { newSignInToken, tokenHashOf } from "./sign-in-tokens.js";

/** A device just signed in, with the token its cookie carries; the token is kept nowhere else. */
export interface NewSignedInDevice {
  readonly token: string;
  readonly device: SignedInDevice;
}

/** Each user's signed-in devices (spec §2.10): signing one in, checking it, and signing them out. */
@Injectable()
export class SignedInDevices {
  constructor(
    private readonly devices: SignedInDeviceRepository,
    private readonly schedule: Schedule,
    private readonly eventBus: EventBus,
  ) {}

  /**
   * Signs the user in on a new device. Only `SignIns.finish` calls it. Throws UserIdNotFound when
   * the user was removed since the sign-in found them.
   */
  async signIn(userId: string, request: SignInRequest): Promise<NewSignedInDevice> {
    const token = newSignInToken();
    const now = this.schedule.now();
    const device = signedInDeviceOf(randomUUID(), userId, tokenHashOf(token), request, now);
    if (!(await this.devices.add(device))) throw new UserIdNotFound();
    await this.eventBus.publish(new SignedIn(userId, device.id, now));
    return { token, device };
  }

  /**
   * The device a token signs in, with its user's name, while it is signed in and its user isn't
   * removed; its use is written now and then. Read afresh each time, never kept in memory: a device
   * signed out, by the host command too, is refused at its next request.
   */
  async signedInOf(token: string): Promise<DeviceWithUserName | undefined> {
    const found = await this.devices.findByTokenHash(tokenHashOf(token));
    const now = this.schedule.now();
    if (found === undefined || !isSignedIn(found.device, now)) return undefined;
    const seen = seenAt(found.device, now);
    if (seen === undefined) return found;
    await this.devices.saveLastSeen(seen);
    return { ...found, device: seen };
  }

  /** Of these devices, the ones no longer signed in: signed out or expired. */
  async signedOutAmong(ids: readonly string[]): Promise<readonly string[]> {
    const now = this.schedule.now();
    const signedIn = new Set(
      (await this.devices.findAll(ids))
        .filter((device) => isSignedIn(device, now))
        .map((device) => device.id),
    );
    return ids.filter((id) => !signedIn.has(id));
  }

  /** The user's devices still signed in, the most recently used first. */
  async listOf(userId: string): Promise<readonly SignedInDevice[]> {
    const now = this.schedule.now();
    return (await this.devices.listOf(userId)).filter((device) => isSignedIn(device, now));
  }

  /** Signs out one of the user's devices; throws SignedInDeviceNotFound when it isn't theirs. */
  async signOut(userId: string, signedInDeviceId: string): Promise<void> {
    if (!(await this.devices.remove(userId, signedInDeviceId))) throw new SignedInDeviceNotFound();
    await this.eventBus.publish(new SignedOut(userId, [signedInDeviceId]));
  }

  /** Signs out every device of the user, as the host command does. */
  async signOutAll(userId: string): Promise<void> {
    await this.publishSignedOut(userId, await this.devices.removeAllOf(userId));
  }

  /** Signs out every device of the user but this one, as changing their password does. */
  async signOutOthers(userId: string, signedInDeviceId: string): Promise<void> {
    await this.publishSignedOut(userId, await this.devices.removeAllOf(userId, signedInDeviceId));
  }

  private async publishSignedOut(userId: string, signedOut: readonly string[]): Promise<void> {
    if (signedOut.length > 0) await this.eventBus.publish(new SignedOut(userId, signedOut));
  }
}
