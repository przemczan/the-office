/** The browser tabs users shared with an Agent. */
export abstract class OperatedTabs {
  /** Whether an Agent may operate a tab of this signed-in device now. */
  abstract isOperated(signedInDeviceId: string): boolean;
}
