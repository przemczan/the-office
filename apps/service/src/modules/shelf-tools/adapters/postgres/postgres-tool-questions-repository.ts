import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { and, asc, count, desc, eq, gt, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { DATABASE, type Database } from "../../../../platform/database/database.js";
import type { OldestAnswerable } from "../../domain/tool-create.js";
import type {
  NewToolQuestion,
  QuestionEnding,
  QuestionPlace,
  RefusedQuestion,
  ToolQuestionEntry,
  UntoldQuestion,
  WaitingQuestion,
} from "../../domain/tool-question.js";
import {
  ToolQuestionsRepository,
  type AnsweredQuestion,
  type QuestionAnswer,
  type QuestionLimit,
} from "../../ports/tool-questions-repository.js";
import { usedOn } from "./postgres-tool-tokens-repository.js";
import { shelfToolDayUse, shelfToolQuestions, shelfTools } from "./shelf-tools.schema.js";

type QuestionRow = typeof shelfToolQuestions.$inferSelect;

@Injectable()
export class PostgresToolQuestionsRepository extends ToolQuestionsRepository {
  constructor(@Inject(DATABASE) private readonly database: Database) {
    super();
  }

  addWithin(
    { questions, since, day }: QuestionLimit,
    asked: NewToolQuestion,
  ): Promise<"added" | "too-many" | "no-tokens"> {
    const { toolId, content, state, at, ...question } = asked;
    return this.database.transaction(async (transaction) => {
      // Under the tool's row lock, so two asked at once never both take the last place.
      const [tool] = await transaction
        .select({ tokenLimit: shelfTools.tokenLimit })
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId))
        .for("update");
      if (!tool) return "too-many";
      const [counted] = await transaction
        .select({ questions: count() })
        .from(shelfToolQuestions)
        .where(
          and(
            eq(shelfToolQuestions.toolId, toolId),
            ne(shelfToolQuestions.state, "refused"),
            gt(shelfToolQuestions.at, since),
          ),
        );
      if ((counted?.questions ?? 0) >= questions) return "too-many";
      if ((await usedOn(transaction, toolId, day)) >= (tool.tokenLimit ?? 0)) return "no-tokens";
      await transaction.insert(shelfToolQuestions).values({
        ...question,
        toolId,
        roleKey: content.person.roleKey,
        personName: content.person.name,
        question: content.question,
        material: state === "asked" ? content.material : null,
        state,
        at,
        firstAt: at,
      });
      return "added";
    });
  }

  async refuse(refused: RefusedQuestion, joinedSince: Date): Promise<void> {
    const { toolId, version, openedBy, person, question, code, refusal, at } = refused;
    const { roleKey, name: personName } = person;
    const latest = { version, openedBy, roleKey, personName, question, refusal, at };
    await this.database.transaction(async (transaction) => {
      const [tool] = await transaction
        .select({ id: shelfTools.id })
        .from(shelfTools)
        .where(eq(shelfTools.id, toolId))
        .for("update");
      if (!tool) return;
      const [last] = await transaction
        .select({ id: shelfToolQuestions.id })
        .from(shelfToolQuestions)
        .where(
          and(
            eq(shelfToolQuestions.toolId, toolId),
            eq(shelfToolQuestions.state, "refused"),
            eq(shelfToolQuestions.refusalCode, code),
            gt(shelfToolQuestions.at, joinedSince),
            // One the user allowed keeps its own entry, as it holds their answer.
            isNull(shelfToolQuestions.allowedAt),
          ),
        )
        .orderBy(desc(shelfToolQuestions.at))
        .limit(1);
      if (last) {
        await transaction
          .update(shelfToolQuestions)
          .set({ ...latest, times: sql`${shelfToolQuestions.times} + 1` })
          .where(eq(shelfToolQuestions.id, last.id));
        return;
      }
      await transaction.insert(shelfToolQuestions).values({
        ...latest,
        id: randomUUID(),
        toolId,
        state: "refused",
        firstAt: at,
        refusalCode: code,
      });
    });
  }

  answer(
    toolId: string,
    questionId: string,
    { ofPage, inBackground }: OldestAnswerable,
    { threadId, by, at }: QuestionAnswer,
  ): Promise<AnsweredQuestion | undefined> {
    return this.database.transaction(async (transaction) => {
      const [asked] = await transaction
        .select()
        .from(shelfToolQuestions)
        .where(
          and(
            eq(shelfToolQuestions.id, questionId),
            eq(shelfToolQuestions.toolId, toolId),
            eq(shelfToolQuestions.state, "asked"),
            or(
              gt(shelfToolQuestions.at, ofPage),
              and(isNull(shelfToolQuestions.openedBy), gt(shelfToolQuestions.at, inBackground)),
            ),
          ),
        )
        .for("update");
      if (!asked) return undefined;
      const { id, version, openedBy, causes } = asked;
      const declined = threadId === null;
      await transaction
        .update(shelfToolQuestions)
        .set({
          state: declined ? "declined" : "answering",
          threadId,
          allowedBy: by,
          allowedAt: at,
          material: null,
          endedAt: declined ? at : null,
          untoldOutcome: declined && openedBy === null ? "declined" : null,
        })
        .where(eq(shelfToolQuestions.id, questionId));
      return { id, toolId, version, openedBy, causes, content: contentOf(asked) };
    });
  }

  async turnToRefused(
    questionId: string,
    { code, refusal, at }: Pick<RefusedQuestion, "code" | "refusal" | "at">,
  ): Promise<void> {
    const allowedInBackground = and(
      isNull(shelfToolQuestions.openedBy),
      isNotNull(shelfToolQuestions.allowedAt),
    );
    await this.database
      .update(shelfToolQuestions)
      .set({
        state: "refused",
        threadId: null,
        refusalCode: code,
        refusal,
        endedAt: at,
        untoldOutcome: sql`case when ${allowedInBackground} then 'failed' end`,
      })
      .where(eq(shelfToolQuestions.id, questionId));
  }

  async end(
    questionId: string,
    { outcome, answer }: QuestionEnding,
    at: Date,
  ): Promise<string | undefined> {
    const [ended] = await this.database
      .update(shelfToolQuestions)
      .set({ state: outcome, endedAt: at, untoldOutcome: outcome, untoldAnswer: answer ?? null })
      .where(and(eq(shelfToolQuestions.id, questionId), eq(shelfToolQuestions.state, "answering")))
      .returning({ toolId: shelfToolQuestions.toolId });
    return ended?.toolId;
  }

  async untold(): Promise<readonly UntoldQuestion[]> {
    const rows = await this.database
      .select()
      .from(shelfToolQuestions)
      .where(isNotNull(shelfToolQuestions.untoldOutcome))
      .orderBy(asc(shelfToolQuestions.endedAt), asc(shelfToolQuestions.id));
    return rows.flatMap(({ untoldOutcome: outcome, untoldAnswer, endedAt, ...row }) => {
      if (outcome === null || endedAt === null) return [];
      const { id, toolId, version, openedBy, causes } = row;
      const ending = { outcome, ...(untoldAnswer !== null && { answer: untoldAnswer }) };
      return [{ id, toolId, version, openedBy, causes, ending, endedAt }];
    });
  }

  async markTold(questionId: string): Promise<void> {
    await this.database
      .update(shelfToolQuestions)
      .set({ untoldOutcome: null, untoldAnswer: null })
      .where(eq(shelfToolQuestions.id, questionId));
  }

  async answering(): Promise<readonly { readonly id: string; readonly threadId: string }[]> {
    const rows = await this.database
      .select({ id: shelfToolQuestions.id, threadId: shelfToolQuestions.threadId })
      .from(shelfToolQuestions)
      .where(eq(shelfToolQuestions.state, "answering"));
    return rows.flatMap(({ id, threadId }) => (threadId === null ? [] : [{ id, threadId }]));
  }

  async forgetThread(questionId: string): Promise<string | undefined> {
    const [question] = await this.database
      .update(shelfToolQuestions)
      .set({ threadId: null })
      .where(and(eq(shelfToolQuestions.id, questionId), isNotNull(shelfToolQuestions.threadId)))
      .returning({ toolId: shelfToolQuestions.toolId });
    return question?.toolId;
  }

  async newest(
    toolId: string,
    after: QuestionPlace | undefined,
    limit: number,
  ): Promise<readonly ToolQuestionEntry[]> {
    const { at, id } = shelfToolQuestions;
    const used = this.database
      .select({
        questionId: shelfToolDayUse.sourceId,
        tokens: sql<string>`sum(${shelfToolDayUse.used})`.as("used_in_all"),
      })
      .from(shelfToolDayUse)
      .where(eq(shelfToolDayUse.toolId, toolId))
      .groupBy(shelfToolDayUse.sourceId)
      .as("used");
    const rows = await this.database
      .select({ question: shelfToolQuestions, tokens: used.tokens })
      .from(shelfToolQuestions)
      .leftJoin(used, eq(used.questionId, id))
      .where(
        and(
          eq(shelfToolQuestions.toolId, toolId),
          after && or(lt(at, after.at), and(eq(at, after.at), lt(id, after.id))),
        ),
      )
      .orderBy(desc(at), desc(id))
      .limit(limit);
    return rows.map(({ question, tokens }) => entryOf(question, Math.max(0, Number(tokens ?? 0))));
  }

  async waitingInBackground(since: Date, toolId?: string): Promise<readonly WaitingQuestion[]> {
    const rows = await this.database
      .select()
      .from(shelfToolQuestions)
      .where(
        and(
          eq(shelfToolQuestions.state, "asked"),
          isNull(shelfToolQuestions.openedBy),
          gt(shelfToolQuestions.at, since),
          toolId === undefined ? undefined : eq(shelfToolQuestions.toolId, toolId),
        ),
      )
      .orderBy(asc(shelfToolQuestions.at), asc(shelfToolQuestions.id));
    return rows.map((row) => ({
      toolId: row.toolId,
      id: row.id,
      content: contentOf(row),
      askedAt: row.at,
    }));
  }

  async causesOf(questionId: string): Promise<readonly string[]> {
    const [question] = await this.database
      .select({ causes: shelfToolQuestions.causes })
      .from(shelfToolQuestions)
      .where(eq(shelfToolQuestions.id, questionId));
    return question?.causes ?? [];
  }

  async deleteBefore(time: Date): Promise<void> {
    await this.database
      .delete(shelfToolQuestions)
      .where(and(lt(shelfToolQuestions.at, time), ne(shelfToolQuestions.state, "answering")));
  }
}

function contentOf({ roleKey, personName, question, material }: QuestionRow) {
  return { person: { roleKey, name: personName }, question, material: material ?? "" };
}

function entryOf(row: QuestionRow, tokens: number): ToolQuestionEntry {
  const { id, question, state, threadId, version, openedBy, at, firstAt, times, refusal } = row;
  const { allowedBy, allowedAt } = row;
  return {
    id,
    person: { roleKey: row.roleKey, name: row.personName },
    question,
    state,
    threadId,
    tokens,
    version,
    openedBy,
    at,
    firstAt,
    times,
    allowed: allowedBy && allowedAt ? { by: allowedBy, at: allowedAt } : null,
    refusal,
  };
}
