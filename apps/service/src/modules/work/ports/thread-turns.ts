/**
 * Whether the person in a Thread is working now, which Conversations keeps in memory: Plan the
 * Initiative and Plan with… open no new planning Thread while the latest one has a turn running,
 * and no git-state operation changes a Task's worktree while a Thread on it has one.
 * The composition root binds it to Work's adapter over Conversations' ThreadsAtWork.
 */
export abstract class ThreadTurns {
  /**
   * Whether the Thread has a turn running now: from a message sent until its turn ends. A Thread
   * waiting for the user, or for a Decision's answer, has none; so has one The Office doesn't know.
   */
  abstract isTurnRunning(threadId: string): Promise<boolean>;

  /**
   * Whether any Thread on the Task has a turn running now, its Stage Threads and the Thread asking
   * among them: a git-state operation on its worktree waits for none.
   */
  abstract isTurnRunningOnTask(taskId: string): Promise<boolean>;
}
