import { Injectable } from "@nestjs/common";
import { PAGE_RESULT_SCHEMAS, type PageRequestKind } from "@the-office/contracts";
import { PageAnswers } from "../../ports/page-answers.js";

/** Checks an answer against the contracts' result schema of the kind asked. */
@Injectable()
export class ContractPageAnswers extends PageAnswers {
  checked(kind: string, answer: unknown): unknown {
    if (!(kind in PAGE_RESULT_SCHEMAS)) return undefined;
    const parsed = PAGE_RESULT_SCHEMAS[kind as PageRequestKind].safeParse(answer);
    return parsed.success ? parsed.data : undefined;
  }
}
