/** What a page answered a kind of request with; the page is untrusted, so each answer is checked. */
export abstract class PageAnswers {
  /** The answer when it is what the kind says; undefined when it is not. */
  abstract checked(kind: string, answer: unknown): unknown;
}
