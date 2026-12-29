/** What Devices tells a Stage's Brief of Android emulators (spec 2.13.1 › The Agent's tools). */
export interface BriefAndroidEmulatorSource {
  /** Whether one could be started for the Task, now or once its turn comes. */
  couldStartFor(taskId: string): Promise<boolean>;
}
