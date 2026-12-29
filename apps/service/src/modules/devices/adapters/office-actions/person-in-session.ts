import { ConnectedDeviceRefused } from "../../domain/connected-device-refused.js";
import type { DeviceConnector } from "../../domain/connected-device.js";
import type { SessionPeople } from "../../ports/session-people.js";

/**
 * The person in the session as who connects or disconnects a device, the user who asked them, or
 * allowed the call, being the record's user.
 */
export async function personInSession(
  sessionPeople: SessionPeople,
  {
    sessionId,
    allowedBy,
  }: {
    readonly sessionId: string;
    readonly allowedBy?: { readonly userId: string; readonly name: string };
  },
): Promise<DeviceConnector> {
  const person = await sessionPeople.personInSession(sessionId);
  if (person === undefined) {
    throw new ConnectedDeviceRefused(["The Office doesn't know whose session this is."]);
  }
  const user = (await sessionPeople.askedByInSession(sessionId)) ?? allowedBy;
  return { userId: user?.userId ?? "", name: user?.name ?? person, person };
}
