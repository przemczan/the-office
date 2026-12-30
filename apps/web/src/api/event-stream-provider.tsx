import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { EVENTS_PATH, type WebEvent } from "@the-office/contracts";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { z } from "zod";
import { ReadGate } from "./read-gate.ts";
import { EventStream, type EventStreamOptions, type EventStreamStatus } from "./event-stream.ts";

/** For each event type the web receives, the queries an event of that type makes stale. */
export type EventInvalidations = Readonly<Record<string, (event: WebEvent) => readonly QueryKey[]>>;

/**
 * For event types that carry what changed, how an event of that type changes the cached queries in
 * place, refetching nothing; or, for those that name exactly which queries they change, refetching
 * only those, where `EventInvalidations` would take each key as a prefix.
 */
export type EventCacheUpdates = Readonly<
  Record<string, (event: WebEvent, queryClient: QueryClient) => void>
>;

/**
 * For a cache update: the event as `schema` reads it, or undefined when this page can't read it,
 * as after an Office update, with the queries it would have changed read again instead.
 */
export function readEvent<Schema extends z.ZodType>(
  schema: Schema,
  event: WebEvent,
  queryClient: QueryClient,
  changes: readonly QueryKey[],
): z.infer<Schema> | undefined {
  const read = schema.safeParse(event);
  if (read.success) return read.data;
  for (const queryKey of changes) void queryClient.invalidateQueries({ queryKey });
  return undefined;
}

const EventStreamContext = createContext<EventStream | undefined>(undefined);
const ReadGateContext = createContext<ReadGate | undefined>(undefined);

type EventListener = (event: WebEvent) => void;

/** Lets a part hear the events of one type the stream already receives (`useOfficeEvent`). */
interface EventListeners {
  listen(eventType: string, listener: EventListener): () => void;
}

const EventListenersContext = createContext<EventListeners | undefined>(undefined);

/** What a part needs to receive one Thread's events: `EventStream`'s, or a test's own. */
export type ThreadEvents = Pick<EventStream, "subscribeToThread">;

/** Provided by `EventStreamProvider`; a test gives its own to send a Thread's events. */
export const ThreadEventsContext = createContext<ThreadEvents | undefined>(undefined);

/**
 * Keeps the queries fresh from the service's domain events while connected, refetching the ones an
 * event makes stale or changing them in place. It connects only while a part signed in holds
 * `useConnectedEventStream` (the shell, once the account has answered), so no WebSocket opens
 * before signing in. As it starts, `readGate` holds the queries' reads until the subscription is in
 * place, the connection fails or the gate's limit passes. Once each connection's subscription is in
 * place, every query is refetched but those still held, which haven't been sent: the events sent
 * before it are lost, and a query read before it would otherwise keep what it read for good. So a
 * page that connects in time refetches only what it read before connecting, and a reconnect
 * everything. `onSignedOut` is called when the service closes the
 * connection as this device was signed out.
 */
export function EventStreamProvider({
  invalidations,
  cacheUpdates,
  onSignedOut,
  readGate: givenGate,
  openWebSocket,
  children,
}: {
  readonly invalidations: EventInvalidations;
  readonly cacheUpdates: EventCacheUpdates;
  readonly onSignedOut: () => void;
  /** The gate the query client reads through (`throughReadGate`); without one, no read is held. */
  readonly readGate?: ReadGate;
  /** A test's own WebSocket; the browser's otherwise. */
  readonly openWebSocket?: (url: string) => WebSocket;
  readonly children: ReactNode;
}): ReactNode {
  const queryClient = useQueryClient();
  const [listeners] = useState(() => new Map<string, Set<EventListener>>());
  const [readGate] = useState(() => givenGate ?? new ReadGate());
  // Read once, as the invalidations are: the app's never change.
  const [eventStream] = useState(() =>
    createEventStream(queryClient, invalidations, cacheUpdates, listeners, readGate, {
      onSignedOut,
      ...(openWebSocket && { openWebSocket }),
    }),
  );
  const [eventListeners] = useState<EventListeners>(() => ({
    listen: (eventType, listener) => {
      const ofType = listeners.get(eventType) ?? new Set<EventListener>();
      listeners.set(eventType, ofType.add(listener));
      return () => {
        ofType.delete(listener);
      };
    },
  }));
  return (
    <EventStreamContext value={eventStream}>
      <EventListenersContext value={eventListeners}>
        <ReadGateContext value={readGate}>
          <ThreadEventsContext value={eventStream}>{children}</ThreadEventsContext>
        </ReadGateContext>
      </EventListenersContext>
    </EventStreamContext>
  );
}

/**
 * Hears each event of `eventType` while mounted, once the queries it makes stale are being read
 * again; only a type the provider's invalidations or cache updates name is received. The callback
 * may change on every render. Outside a provider, as in a test that renders a part alone, nothing
 * is heard.
 */
export function useOfficeEvent(eventType: string, onEvent: EventListener): void {
  const eventListeners = useContext(EventListenersContext);
  const latest = useRef(onEvent);
  useLayoutEffect(() => {
    latest.current = onEvent;
  });
  useEffect(
    () => eventListeners?.listen(eventType, (event) => latest.current(event)),
    [eventListeners, eventType],
  );
}

/**
 * Receives the event types for one Thread while mounted (`EventStream.subscribeToThread`), the
 * only way to receive a thread-scoped type; `onSubscribed` once per connection, the first one
 * included, for reading again what a lost connection missed. Subscribed again only when the Thread
 * or the types change, so the callbacks may change on every render. Outside a provider, as in a
 * test that renders a part alone, nothing is received.
 */
export function useThreadEvents({
  threadId,
  eventTypes,
  onEvent,
  onSubscribed,
}: {
  readonly threadId: string;
  readonly eventTypes: readonly string[];
  readonly onEvent: (event: WebEvent) => void;
  readonly onSubscribed?: () => void;
}): void {
  const threadEvents = useContext(ThreadEventsContext);
  const latest = useRef({ onEvent, onSubscribed });
  useLayoutEffect(() => {
    latest.current = { onEvent, onSubscribed };
  });
  const types = eventTypes.join(" ");
  useEffect(() => {
    if (threadEvents === undefined) return;
    return threadEvents.subscribeToThread({
      threadId,
      eventTypes: types.split(" "),
      onEvent: (event) => latest.current.onEvent(event),
      onSubscribed: () => latest.current.onSubscribed?.(),
    });
  }, [threadEvents, threadId, types]);
}

/**
 * Connects the event stream while `connected` and this part is mounted, and stops it otherwise.
 * Held by the shell once the account has answered; one holder at a time. The reads that start while
 * it first connects wait for its subscription, unless `holdsReads` is or turns false.
 */
export function useConnectedEventStream(
  connected: boolean,
  { holdsReads = true }: { readonly holdsReads?: boolean } = {},
): void {
  const eventStream = useContext(EventStreamContext);
  const readGate = useContext(ReadGateContext);
  useEffect(() => {
    if (eventStream === undefined || !connected) return;
    eventStream.start();
    return () => eventStream.stop();
  }, [eventStream, connected]);
  // After the start above, which holds them.
  useEffect(() => {
    if (connected && !holdsReads) readGate?.open();
  }, [readGate, connected, holdsReads]);
}

/** Whether the web is connected to the service's events, or connecting to them again. */
export function useEventStreamStatus(): EventStreamStatus {
  const eventStream = useContext(EventStreamContext);
  if (eventStream === undefined) {
    throw new Error("useEventStreamStatus needs an EventStreamProvider.");
  }
  return useSyncExternalStore(eventStream.subscribe, eventStream.status);
}

/**
 * How many times the event stream's subscription has been put in place, counted up on each
 * connection, the first one included. As it counts up, every query already read is refetched, and
 * one whose read was held is read for the first time, so what a part reads from the next fetch on
 * is read after it.
 */
export function useEventStreamSubscriptions(): number {
  const eventStream = useContext(EventStreamContext);
  if (eventStream === undefined) {
    throw new Error("useEventStreamSubscriptions needs an EventStreamProvider.");
  }
  return useSyncExternalStore(eventStream.subscribe, eventStream.subscriptions);
}

/**
 * Whether The Office was updated since this page opened: the service serves another build of the
 * web app than the one this tab runs (`EventStream.webAppUpdated`).
 */
export function useWebAppUpdated(): boolean {
  const eventStream = useContext(EventStreamContext);
  if (eventStream === undefined) {
    throw new Error("useWebAppUpdated needs an EventStreamProvider.");
  }
  return useSyncExternalStore(eventStream.subscribe, eventStream.webAppUpdated);
}

function createEventStream(
  queryClient: QueryClient,
  invalidations: EventInvalidations,
  cacheUpdates: EventCacheUpdates,
  listeners: ReadonlyMap<string, ReadonlySet<EventListener>>,
  readGate: ReadGate,
  connection: Pick<EventStreamOptions, "onSignedOut" | "openWebSocket">,
): EventStream {
  const eventStream = new EventStream({
    ...connection,
    url: eventsUrl(window.location),
    eventTypes: [...Object.keys(invalidations), ...Object.keys(cacheUpdates)],
    // Each part apart, so one that fails on the event leaves the others to take it.
    onEvent: (event) => {
      const cacheUpdate = cacheUpdates[event.type];
      if (cacheUpdate) apart(event, () => cacheUpdate(event, queryClient));
      const invalidation = invalidations[event.type];
      if (invalidation) {
        apart(event, () => {
          for (const queryKey of invalidation(event)) {
            void queryClient.invalidateQueries({ queryKey });
          }
        });
      }
      for (const listener of listeners.get(event.type) ?? []) apart(event, () => listener(event));
    },
    onSubscribed: () => {
      void queryClient.invalidateQueries({ predicate: (query) => !readGate.holds(query) });
      readGate.open();
    },
  });
  let status = eventStream.status();
  eventStream.subscribe(() => {
    if (eventStream.status() === status) return;
    status = eventStream.status();
    // Only a start connects; a lost connection or a failed attempt reconnects.
    if (status === "connecting") readGate.hold();
    else if (status !== "connected") readGate.open();
  });
  return eventStream;
}

/** Runs one part's handling of an event, telling the console, never the caller, when it fails. */
function apart(event: WebEvent, handle: () => void): void {
  try {
    handle();
  } catch (error) {
    console.error(`Handling the event ${event.type} failed.`, error);
  }
}

function eventsUrl(location: Location): string {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}${EVENTS_PATH}`;
}
