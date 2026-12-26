import { z } from "zod";
import { ciRunStatusSchema } from "./ci-runs.js";

// What a Shelf tool reads of a Project's repository on GitHub with `office.repository`, once a user
// allowed it (spec 2.19.1, "Repository"): the calls, and answers that hold these fields and no
// others. A tool names a Project, never an address, and no answer holds one that carries a token.

/** How much one file may hold for a tool to read it. */
export const SHELF_TOOL_REPOSITORY_FILE_MAX_BYTES = 1024 * 1024;

const projectSchema = z.string().min(1);
/** The `next` of the page before. */
const afterSchema = z.string().min(1).optional();
/** A branch, a tag or a commit; the default branch when left out. */
const refSchema = z.string().min(1).optional();
const listedStateSchema = z.enum(["open", "closed", "all"]).default("open");

/** Each call that reads a repository; `shelfToolCallSchema` takes them beside the others. */
export const shelfToolRepositoryCallSchemas = [
  z.strictObject({
    call: z.literal("repository.releases"),
    project: projectSchema,
    after: afterSchema,
  }),
  z.strictObject({
    call: z.literal("repository.tags"),
    project: projectSchema,
    after: afterSchema,
  }),
  z.strictObject({
    call: z.literal("repository.commits"),
    project: projectSchema,
    ref: refSchema,
    /** Only those that changed this file or folder. */
    path: z.string().min(1).optional(),
    after: afterSchema,
  }),
  z.strictObject({
    call: z.literal("repository.pull-requests"),
    project: projectSchema,
    state: listedStateSchema,
    after: afterSchema,
  }),
  z.strictObject({
    call: z.literal("repository.issues"),
    project: projectSchema,
    state: listedStateSchema,
    after: afterSchema,
  }),
  z.strictObject({
    call: z.literal("repository.ci-runs"),
    project: projectSchema,
    branch: z.string().min(1).optional(),
    after: afterSchema,
  }),
  z.strictObject({
    call: z.literal("repository.files"),
    project: projectSchema,
    /** The root when left out. */
    folder: z.string().default(""),
    ref: refSchema,
  }),
  z.strictObject({
    call: z.literal("repository.file"),
    project: projectSchema,
    path: z.string().min(1),
    ref: refSchema,
  }),
] as const;

const momentSchema = z.iso.datetime();
/** The record's page on GitHub, an ordinary address. */
const pageAddressSchema = z.url();
const labelsSchema = z.array(z.string()).readonly();
/** Null on the last page. */
const nextSchema = z.string().nullable();

const releaseSchema = z.object({
  tag: z.string(),
  name: z.string(),
  /** Markdown. */
  notes: z.string(),
  isPreRelease: z.boolean(),
  publishedAt: momentSchema,
  author: z.string(),
  address: pageAddressSchema,
});

const tagSchema = z.object({ name: z.string(), commit: z.string() });

const commitSchema = z.object({
  id: z.string(),
  message: z.string(),
  /** The author's name, without their email address. */
  author: z.string(),
  at: momentSchema,
  address: pageAddressSchema,
});

const pullRequestSchema = z.object({
  number: z.int().positive(),
  title: z.string(),
  /** Markdown, as an issue's. */
  body: z.string(),
  state: z.enum(["open", "closed", "merged"]),
  isDraft: z.boolean(),
  author: z.string(),
  labels: labelsSchema,
  /** The branch it is from, and the one it goes into. */
  from: z.string(),
  into: z.string(),
  openedAt: momentSchema,
  closedAt: momentSchema.nullable(),
  mergedAt: momentSchema.nullable(),
  address: pageAddressSchema,
});

const issueSchema = z.object({
  number: z.int().positive(),
  title: z.string(),
  body: z.string(),
  state: z.enum(["open", "closed"]),
  author: z.string(),
  labels: labelsSchema,
  openedAt: momentSchema,
  closedAt: momentSchema.nullable(),
  address: pageAddressSchema,
});

/** Its log isn't here, as a log may hold what a secret printed. */
const ciRunSchema = z.object({
  id: z.int().positive(),
  /** The Workflow's name. */
  name: z.string(),
  title: z.string(),
  number: z.int().positive(),
  event: z.string(),
  branch: z.string().nullable(),
  commit: z.string(),
  state: ciRunStatusSchema,
  startedAt: momentSchema.nullable(),
  updatedAt: momentSchema,
  address: pageAddressSchema,
});

const entrySchema = z.object({
  name: z.string(),
  path: z.string(),
  kind: z.enum(["file", "folder", "link", "submodule"]),
  size: z.int().nonnegative(),
});

const fileSchema = z.object({
  /** In base64. */
  bytes: z.base64(),
  size: z.int().nonnegative(),
});

/** What each call answers, by its name. */
export const shelfToolRepositoryAnswerSchemas = {
  "repository.releases": z.object({
    releases: z.array(releaseSchema).readonly(),
    next: nextSchema,
  }),
  "repository.tags": z.object({ tags: z.array(tagSchema).readonly(), next: nextSchema }),
  "repository.commits": z.object({ commits: z.array(commitSchema).readonly(), next: nextSchema }),
  "repository.pull-requests": z.object({
    pullRequests: z.array(pullRequestSchema).readonly(),
    next: nextSchema,
  }),
  /** A page may hold fewer than the others, as GitHub lists pull requests among them. */
  "repository.issues": z.object({ issues: z.array(issueSchema).readonly(), next: nextSchema }),
  "repository.ci-runs": z.object({ ciRuns: z.array(ciRunSchema).readonly(), next: nextSchema }),
  /** Null when there is no such folder. */
  "repository.files": z.object({ entries: z.array(entrySchema).readonly().nullable() }),
  /** Null when there is no such file. */
  "repository.file": z.object({ file: fileSchema.nullable() }),
} as const;

export type ShelfToolRepositoryReadName = keyof typeof shelfToolRepositoryAnswerSchemas;
export type ShelfToolRepositoryAnswers = {
  readonly [Name in ShelfToolRepositoryReadName]: z.infer<
    (typeof shelfToolRepositoryAnswerSchemas)[Name]
  >;
};
