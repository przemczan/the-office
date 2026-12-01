/**
 * Which signed-in devices may run script from the page bridge in their tab (spec §6, "The web app's
 * pages"): the built web app's pages get `'unsafe-eval'` in their CSP for those devices alone. Bound
 * in `app.module.ts` to the page bridge's shared tabs, so the platform never imports a module.
 */
export abstract class PageScriptAllowance {
  /** Whether any device is allowed now, so a page request asks about its device only then. */
  abstract anyDeviceAllowed(): boolean;

  /** Whether the signed-in device is allowed now: it has a share with operate access, open or reconnecting. */
  abstract allowsEvalOn(signedInDeviceId: string): boolean;
}

/** No device is ever allowed: what the web app is bound to where nothing shares a tab. */
export class NoPageScripts extends PageScriptAllowance {
  anyDeviceAllowed(): boolean {
    return false;
  }

  allowsEvalOn(): boolean {
    return false;
  }
}
