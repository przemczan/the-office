/**
 * The users' names, removed users included, for the records Projects keeps by user id. The
 * composition root binds it to Users.
 */
export abstract class UserNames {
  /** The names of the users of these ids it knows, by id. */
  abstract namesOf(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
