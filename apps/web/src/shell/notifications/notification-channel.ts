import type { NamedShelfTool } from "@the-office/contracts";

/** Who speaks in a Notification. */
export interface NotificationPerson {
  readonly roleKey: string;
  readonly name: string;
}

/** A tool speaking for itself, which the user can mute where it speaks. */
export interface NotificationTool {
  readonly face: NamedShelfTool;
  readonly mute: () => void;
}

/** A page outside The Office a Notification links, such as a CI run's on the code host. */
export interface NotificationLink {
  readonly label: string;
  readonly url: string;
}

/** A Notification as a channel shows it (spec §2.7): the person, one line, what it is about. */
export interface ShownNotification {
  readonly id: string;
  /** Undefined when The Office speaks, which has no person (spec §2.7 Defaults). */
  readonly person: NotificationPerson | undefined;
  /** Speaks in the person's place, for what a tool tells the users itself. */
  readonly tool?: NotificationTool | undefined;
  readonly line: string;
  /** The Task and its Project, or the site a tool's own opens; undefined for the Office's own kinds. */
  readonly about: string | undefined;
  /** Shown by the channels that can hold a link: the toast, not the desktop. */
  readonly link?: NotificationLink | undefined;
  /** Opens what the Notification points to. */
  readonly open: () => void;
}

/**
 * One way a Notification reaches the user in the browser, behind one port: in-app and desktop in
 * tier 1. Showing carries no action buttons; clearing takes it off the channel once the user
 * handled what it points to.
 */
export interface NotificationChannel {
  show(notification: ShownNotification): void;
  clear(notificationId: string): void;
}
