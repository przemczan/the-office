/** A call the page bridge refuses, in words an Agent or the user can act on. */
export class PageBridgeRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PageBridgeRefused";
  }

  static notShared(): PageBridgeRefused {
    return new PageBridgeRefused(
      "No tab is shared with this Thread. Only the user can share a tab, from the web app's top bar.",
    );
  }

  static wrongThread(): PageBridgeRefused {
    return new PageBridgeRefused("That tab is shared with another Thread, not this one.");
  }

  static severalTabs(): PageBridgeRefused {
    return new PageBridgeRefused(
      "Several tabs are shared with this Thread: say which, with the tab id list_shared_tabs gives.",
    );
  }

  static notAllowed(): PageBridgeRefused {
    return new PageBridgeRefused(
      "Your Authority doesn't allow Read the page, so you can't read the shared tab.",
    );
  }

  static notTheUsersThread(): PageBridgeRefused {
    return new PageBridgeRefused(
      "The tab is shared by a user other than the one you are working for in this Thread.",
    );
  }

  static tabClosed(): PageBridgeRefused {
    return new PageBridgeRefused(
      "The tab closed before it answered. If the user reloaded it, try again in a moment.",
    );
  }

  static tabNotConnected(): PageBridgeRefused {
    return new PageBridgeRefused(
      "The shared tab isn't connected now; it may be reloading. Try again in a moment.",
    );
  }

  static busy(): PageBridgeRefused {
    return new PageBridgeRefused(
      "The tab is busy with another request. Wait for it, then ask again.",
    );
  }

  static timedOut(seconds: number): PageBridgeRefused {
    return new PageBridgeRefused(
      `The tab didn't answer within ${seconds} s; it may be frozen or busy.`,
    );
  }

  static interrupted(): PageBridgeRefused {
    return new PageBridgeRefused("The request was interrupted.");
  }

  static pageProblem(problem: string): PageBridgeRefused {
    return new PageBridgeRefused(`The page couldn't answer: ${problem}`);
  }

  static unreadableAnswer(): PageBridgeRefused {
    return new PageBridgeRefused("The page's answer wasn't in the form The Office expects.");
  }

  static readOnly(): PageBridgeRefused {
    return new PageBridgeRefused(
      "Sharing a tab with operate access isn't offered yet; share it to read.",
    );
  }

  static noSuchThread(): PageBridgeRefused {
    return new PageBridgeRefused(
      "A tab can be shared with a person's chat or their Thread on a Task, and this isn't one.",
    );
  }
}

/** No shared tab, or one of another user. */
export class SharedTabNotFound extends Error {
  constructor(id: string) {
    super(`There is no shared tab "${id}".`);
    this.name = "SharedTabNotFound";
  }
}
