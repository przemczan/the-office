/** A request for the page to answer: what to read, and its parameters as the kind defines them. */
export interface PageRequest {
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
}

/** What a page tells the service over its socket. */
export type PageMessage =
  | { readonly type: "hello" | "pageChanged"; readonly route: string; readonly title: string }
  | {
      readonly type: "answer";
      readonly requestId: string;
      readonly result?: unknown;
      readonly problem?: string | undefined;
    };

/** What the page bridge needs of one tab's socket, so the application never sees `ws`. */
export interface PageBridgeLink {
  /** Sends a request for the page to answer. */
  sendRequest(requestId: string, request: PageRequest): void;
  /** Tells the page its share ended, and closes the socket. */
  closeAsEnded(reason: string): void;
  /** Closes the socket as another one took the share over. */
  closeAsTaken(): void;
  /** Calls `listener` with each message the page sends. */
  onMessage(listener: (message: PageMessage) => void): void;
  /** Calls `listener` once the socket closed, however it did. */
  onClosed(listener: () => void): void;
}
