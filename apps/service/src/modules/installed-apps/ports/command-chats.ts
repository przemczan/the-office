/** Which chat was opened to propose which app's commands (spec §2.18, "Setting commands"). */
export abstract class CommandChatRepository {
  abstract add(chat: { readonly threadId: string; readonly installedAppId: string }): Promise<void>;

  /** The app the Thread may propose commands for; undefined for any other Thread. */
  abstract appOf(threadId: string): Promise<string | undefined>;
}

/** The chat Threads, which Conversations owns. */
export abstract class CommandChatThreads {
  /**
   * A new chat Thread, with no message sent, with whoever holds "Onboards and repairs Projects".
   * Throws `InstalledAppRefused` when nobody holds it or their Chat is off.
   */
  abstract start(title: string): Promise<{ readonly threadId: string; readonly roleKey: string }>;

  /** The Thread that has the engine session now. */
  abstract threadInSession(sessionId: string): Promise<string | undefined>;
}
