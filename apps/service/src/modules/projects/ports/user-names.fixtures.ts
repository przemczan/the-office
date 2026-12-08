import { Injectable, Module } from "@nestjs/common";
import { UserNames } from "./user-names.js";

/** The users' names a test sets, by id; a user it didn't set is unknown. */
@Injectable()
export class UserNamesForTests extends UserNames {
  readonly names = new Map<string, string>();

  async namesOf(userIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return new Map(
      userIds.flatMap((id) => {
        const name = this.names.get(id);
        return name === undefined ? [] : [[id, name] as const];
      }),
    );
  }
}

/** Provides `UserNamesForTests`, for a test that registers ProjectsModule without Users. */
@Module({ providers: [UserNamesForTests], exports: [UserNamesForTests] })
export class UserNamesForTestsModule {}
