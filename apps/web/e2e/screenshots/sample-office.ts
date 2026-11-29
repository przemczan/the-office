// What the sample office "Kestrel Studio" holds: three Projects, one Pipeline and nineteen Tasks.
// Fictional data only: nothing here names a real person, path, e-mail address or repository.
import type { ProjectMarkColour, Priority, Stage, TaskKind } from "@the-office/contracts";

export type ProjectKey = "android" | "web" | "ledger";

export const PROJECTS: Readonly<
  Record<
    ProjectKey,
    {
      readonly name: string;
      readonly folder: string;
      readonly mark: { readonly label: string; readonly colour: ProjectMarkColour };
      /** The files the Project's test targets run, committed as its first commit. */
      readonly files: Readonly<Record<string, string>>;
    }
  >
> = {
  android: {
    name: "Fieldnotes Android",
    folder: "fieldnotes-android",
    mark: { label: "FA", colour: "teal" },
    files: {
      "README.md": "# Fieldnotes Android\n\nA bird-watching notebook, in Kotlin.\n",
      "build.gradle.kts": 'plugins { kotlin("android") version "2.1.20" }\n',
      "scripts/build-debug.sh": "#!/bin/sh\nmkdir -p app/build/outputs/apk/debug\n",
    },
  },
  web: {
    name: "Fieldnotes web",
    folder: "fieldnotes-web",
    mark: { label: "FW", colour: "violet" },
    files: {
      "README.md": "# Fieldnotes web\n\nThe notebook's site, built with Astro.\n",
      "package.json": '{ "name": "fieldnotes-web", "scripts": { "build": "astro build" } }\n',
      "scripts/serve.sh": "#!/bin/sh\nexec node --version\n",
    },
  },
  ledger: {
    name: "Ledger API",
    folder: "ledger-api",
    mark: { label: "LA", colour: "gray" },
    files: {
      "README.md": "# Ledger API\n\nThe service behind the notebook's accounts and sync.\n",
      "package.json": '{ "name": "ledger-api", "scripts": { "build": "tsc" } }\n',
    },
  },
};

export const PIPELINE_NAME = "Design and implement";

const next = (to: string | null) => ({ to, condition: null });

/** Plan → Create a design → Review the design (Gate) → Implement → Review & fix → Tests → Publish. */
export function designAndImplementStages(): Stage[] {
  return [
    {
      kind: "agent",
      key: "plan",
      name: "Plan",
      role: "planner",
      optional: false,
      brief: "Write the Plan and the Definition of Done from the Task's record.",
      session: "fresh",
      budget: 120_000,
      routes: [next("create-a-design")],
    },
    {
      kind: "agent",
      key: "create-a-design",
      name: "Create a design",
      role: "developer",
      optional: false,
      brief: "Design the change: the parts it touches, the interfaces and the risks.",
      session: "fresh",
      budget: 200_000,
      routes: [next("review-the-design")],
    },
    {
      kind: "gate",
      key: "review-the-design",
      name: "Review the design",
      optional: false,
      routes: [next("implement")],
    },
    {
      kind: "agent",
      key: "implement",
      name: "Implement",
      role: "developer",
      optional: false,
      brief: "Implement the Plan until the Definition of Done is met.",
      session: "fresh",
      budget: 250_000,
      routes: [next("review-and-fix")],
    },
    {
      kind: "agent",
      key: "review-and-fix",
      name: "Review & fix",
      role: "reviewer",
      optional: false,
      brief: "Review the diff against the Plan and the Definition of Done, then fix what you find.",
      session: "fresh",
      budget: 370_000,
      routes: [
        {
          to: "implement",
          limit: 2,
          condition: {
            combine: "all",
            tests: [{ kind: "choice", words: "the review found work that needs redoing" }],
          },
        },
        next("tests"),
      ],
    },
    {
      kind: "script",
      key: "tests",
      name: "Tests",
      command: "test",
      optional: false,
      routes: [next("publish")],
    },
    { kind: "publish", key: "publish", name: "Publish", optional: false, routes: [next(null)] },
  ] as Stage[];
}

/** Where a Task stands in the sample office at 14:30. */
export type TaskStanding =
  | "backlog"
  | "planning"
  | "ready"
  | "queued"
  | "implementing"
  | "reviewing"
  | "at-the-gate"
  | "paused"
  | "done"
  | "dropped";

export interface TaskSpec {
  readonly key: string;
  readonly title: string;
  readonly project: ProjectKey;
  readonly priority: Priority;
  readonly kind: TaskKind;
  readonly tags: readonly string[];
  readonly standing: TaskStanding;
  /** The Initiative it belongs to, by its key. */
  readonly initiative?: "accounts" | "spring";
  readonly description: string;
  readonly plan: string;
  readonly definitionOfDone: readonly string[];
  /** Days before the seeded day it was made, and when it was done: days before, then the time. */
  readonly madeDaysAgo: number;
  readonly endedAt?: { readonly daysAgo: number; readonly time: string };
  /** Archived by the user the evening it ended, so it is off the board and in Work › Archived. */
  readonly archived?: true;
  /** What its Stages reported, by Stage key, for the Handover notes. */
  readonly notes?: Readonly<Record<string, string>>;
}

export const TASKS: readonly TaskSpec[] = [
  {
    key: "offline-sync",
    title: "Offline sync for sightings",
    project: "android",
    priority: "high",
    kind: "feature",
    tags: ["sync", "mobile"],
    standing: "implementing",
    initiative: "accounts",
    madeDaysAgo: 5,
    description:
      "Sightings written without a signal should reach the notebook once the phone is back online, without losing or doubling any.",
    plan: [
      "## Goal",
      "Keep every sighting written offline and send it, in order, when the connection returns.",
      "",
      "## Steps",
      "- A Room table `sync_queue` holds each sighting's change until it is sent.",
      "- A `SyncWorker` sends the oldest change first and backs off after a failure.",
      "- On a conflict the newer edit wins, by the edit's own time.",
      "- A setting syncs on mobile data only, off by default.",
    ].join("\n"),
    definitionOfDone: [
      "A sighting written offline is sent once the phone is online again.",
      "Changes are sent oldest first and none is sent twice.",
      "On a conflict the newer edit wins.",
      "A failed send is retried with a growing delay.",
      "The setting to sync on mobile data only works.",
    ],
    notes: {
      plan: "The queue is a Room table so it survives a restart. Conflicts are settled by the edit's own time, not the server's.",
      "create-a-design":
        "Design in docs/design/offline-sync.md: queue table, worker, back-off of 30 s doubling to 1 h. Risk: two phones editing one sighting.",
    },
  },
  {
    key: "export-csv",
    title: "Export sightings as CSV",
    project: "android",
    priority: "normal",
    kind: "feature",
    tags: ["export"],
    standing: "planning",
    madeDaysAgo: 1,
    description:
      "People want their sightings in a spreadsheet, for their own counts and for sending to a local bird club.",
    plan: "",
    definitionOfDone: [],
  },
  {
    key: "location-crash",
    title: "Fix crash when location is off",
    project: "android",
    priority: "high",
    kind: "bug",
    tags: ["crash", "map"],
    standing: "reviewing",
    madeDaysAgo: 2,
    description:
      "The map screen closes with a NullPointerException when location is turned off in the phone's settings.",
    plan: [
      "## Goal",
      "The map opens with location off and shows the last known place, or the whole country when there is none.",
      "",
      "## Steps",
      "- `LocationProvider.current()` answers `Location?` instead of throwing.",
      "- The map falls back to the last sighting's place.",
      "- A test for each of: location on, off, and off with no sighting yet.",
    ].join("\n"),
    definitionOfDone: [
      "The map opens with location off and doesn't crash.",
      "It centres on the last sighting, or on the country when there is none.",
      "The unit tests for all three cases pass.",
    ],
    notes: {
      plan: "The crash is `LocationProvider.current()!!` on a null location. A null answer plus a fallback is enough; no permission change.",
      implement:
        "`current()` answers `Location?`, the map falls back to the last sighting. Three tests added.",
    },
  },
  {
    key: "dark-map-tiles",
    title: "Dark map tiles",
    project: "android",
    priority: "low",
    kind: "feature",
    tags: ["map", "ui"],
    standing: "done",
    initiative: "spring",
    madeDaysAgo: 4,
    endedAt: { daysAgo: 0, time: "12:55" },
    description:
      "The map stays bright when the rest of the app is dark. Use a dark tile set at night.",
    plan: "Switch the tile source with the app's theme and cache both sets.\n\n- `TileSource` picks light or dark by the theme.\n- The dark set is cached apart.",
    definitionOfDone: [
      "The map uses dark tiles in the dark theme.",
      "Switching the theme switches the tiles at once.",
      "Both tile sets are cached.",
    ],
    notes: {
      plan: "A TileSource keyed by the theme; the cache key gets the theme in it.",
      implement:
        "TileSource added; the map view re-reads it on a theme change. Cache keyed by theme.",
      "review-and-fix": "One fix: the attribution text was white on white in the light theme.",
    },
  },
  {
    key: "photo-attachments",
    title: "Photo attachments on a sighting",
    project: "android",
    priority: "normal",
    kind: "feature",
    tags: ["photos"],
    standing: "at-the-gate",
    madeDaysAgo: 3,
    description:
      "Attach up to four photos to a sighting, kept on the phone and sent with the sighting.",
    plan: "## Goal\nAttach up to four photos to a sighting.\n\n## Steps\n- Pick from the gallery or take one.\n- Keep a scaled copy, 1600 px on the long side.\n- Send them with the sighting.",
    definitionOfDone: [
      "A sighting holds up to four photos.",
      "Photos are scaled before they are kept.",
      "They are sent with the sighting.",
    ],
    notes: {
      plan: "Four photos a sighting keeps the sync payload under 3 MB on average.",
      "create-a-design":
        "Design in docs/design/photos.md: scaled copies in app storage, one row per photo, upload after the sighting. Open risk: storage on small phones.",
    },
  },
  {
    key: "species-search",
    title: "Species search by first letters",
    project: "android",
    priority: "normal",
    kind: "feature",
    tags: ["search"],
    standing: "queued",
    madeDaysAgo: 2,
    description:
      "Typing the first letters of a bird's name should narrow the species list at once.",
    plan: "Filter the species list on a prefix of the common or the Latin name, case-insensitively.",
    definitionOfDone: ['Typing "rob" lists the robin first.', "It matches the Latin name too."],
  },
  {
    key: "kotlin-2-2",
    title: "Upgrade to Kotlin 2.2",
    project: "android",
    priority: "low",
    kind: "chore",
    tags: ["build"],
    standing: "paused",
    madeDaysAgo: 3,
    description: "Move the app to Kotlin 2.2 and the matching Compose compiler.",
    plan: "Bump the Kotlin and Compose plugins, fix what the new compiler refuses, run every test.",
    definitionOfDone: ["The app builds with Kotlin 2.2.", "Every unit test passes."],
    notes: {
      plan: "The Compose compiler plugin is part of Kotlin from 2.0, so only one version to move.",
    },
  },
  {
    key: "pricing-page",
    title: "Pricing page",
    project: "web",
    priority: "normal",
    kind: "feature",
    tags: ["site"],
    standing: "queued",
    madeDaysAgo: 2,
    description: "A page with the three plans, what each includes and a button to start.",
    plan: "Add `/pricing` with three plan cards and a comparison table.",
    definitionOfDone: ["The page lists the three plans.", "Each plan has a Start button."],
  },
  {
    key: "polish-translation",
    title: "Polish translation of the landing page",
    project: "web",
    priority: "low",
    kind: "chore",
    tags: ["i18n"],
    standing: "queued",
    madeDaysAgo: 4,
    description: "Translate the landing page's text to Polish and add a language switch.",
    plan: "Add Astro i18n routing with `pl` and move the landing page's text into one file per language.",
    definitionOfDone: [
      "The landing page reads in Polish at /pl.",
      "The language switch keeps the page.",
    ],
  },
  {
    key: "spring-guide",
    title: "Blog: spring migration guide",
    project: "web",
    priority: "low",
    kind: "chore",
    tags: ["blog"],
    standing: "backlog",
    madeDaysAgo: 1,
    description:
      "A post on where to watch for the spring migration and how to log it in Fieldnotes.",
    plan: "",
    definitionOfDone: [],
  },
  {
    key: "sign-in-google",
    title: "Sign-in with Google",
    project: "web",
    priority: "high",
    kind: "feature",
    tags: ["accounts"],
    standing: "done",
    initiative: "accounts",
    madeDaysAgo: 6,
    endedAt: { daysAgo: 1, time: "11:20" },
    description:
      "Let people sign in to the notebook's site with their Google account instead of a password.",
    plan: "Add Google's OpenID Connect flow beside the password form and link the account by its verified e-mail address.",
    definitionOfDone: [
      "The sign-in page offers Google.",
      "A returning person lands on their own notebook.",
      "The e-mail address must be verified by Google.",
    ],
    notes: {
      plan: "Authorization-code flow with PKCE; the callback links by verified e-mail.",
      "create-a-design":
        "Design: one `/auth/google` route pair, a `linked_accounts` table, state kept in a signed cookie.",
      implement:
        "Flow and callback done; unverified e-mail addresses are refused with a plain message.",
      "review-and-fix":
        "Fixed: the state cookie wasn't `SameSite=Lax`, so it was lost on the way back.",
    },
  },
  {
    key: "rate-limit",
    title: "Rate limit the public API",
    project: "ledger",
    priority: "high",
    kind: "feature",
    tags: ["api", "security"],
    standing: "planning",
    initiative: "accounts",
    madeDaysAgo: 1,
    description:
      "The public routes have no limit, so one noisy client can slow everyone. Limit each caller.",
    plan: "",
    definitionOfDone: [],
  },
  {
    key: "paginate-sightings",
    title: "Paginate /sightings",
    project: "ledger",
    priority: "normal",
    kind: "feature",
    tags: ["api"],
    standing: "queued",
    initiative: "accounts",
    madeDaysAgo: 3,
    description:
      "`GET /sightings` answers every sighting at once. Page it by a cursor, 50 at a time.",
    plan: "Page by a cursor on the sighting's time and id, 50 to a page, with a `next` cursor.",
    definitionOfDone: [
      "The endpoint answers pages of 50 with a next cursor.",
      "The last page has no cursor.",
    ],
  },
  {
    key: "postgres-17",
    title: "Postgres 17",
    project: "ledger",
    priority: "normal",
    kind: "chore",
    tags: ["database"],
    standing: "implementing",
    madeDaysAgo: 2,
    description: "Move the development container and the CI service from Postgres 16 to 17.",
    plan: "Change the image in `.devcontainer` and CI, run the migrations on 17 and check the extensions load.",
    definitionOfDone: [
      "The dev container runs Postgres 17.",
      "CI runs on Postgres 17.",
      "The migrations and the tests pass on 17.",
    ],
    notes: {
      plan: "No extension is pinned to 16; the nightly backup's restore is the one thing to check.",
    },
  },
  {
    key: "nightly-backups",
    title: "Nightly backups",
    project: "ledger",
    priority: "normal",
    kind: "chore",
    tags: ["database", "ops"],
    standing: "done",
    initiative: "spring",
    madeDaysAgo: 5,
    endedAt: { daysAgo: 1, time: "15:40" },
    description: "Dump the database every night and keep the last fourteen dumps.",
    plan: "A scheduled job runs `pg_dump`, compresses it and removes dumps older than fourteen days.",
    definitionOfDone: [
      "A dump is made every night.",
      "Only the last fourteen are kept.",
      "A restore script is documented.",
    ],
    notes: {
      plan: "Run from the service's own scheduler so no cron is needed on the host.",
      implement: "Job added with a 14-day keep; `ops/backup/restore.sh` documented in the README.",
      "review-and-fix": "Fixed: the dump file was world-readable; now 0600.",
    },
  },
  {
    key: "audit-log",
    title: "Audit log for account changes",
    project: "ledger",
    priority: "normal",
    kind: "feature",
    tags: ["accounts"],
    standing: "done",
    initiative: "accounts",
    madeDaysAgo: 6,
    endedAt: { daysAgo: 1, time: "10:05" },
    description:
      "Keep a record of who changed an account's e-mail, password or linked sign-in, and when.",
    plan: "An append-only `audit_log` table written in the same transaction as the change, and `GET /accounts/:id/audit`.",
    definitionOfDone: [
      "Every account change writes an entry.",
      "The entry names who and when.",
      "The endpoint pages the entries.",
    ],
    notes: {
      plan: "Written in the same transaction, so a failed change leaves no entry and a made one always has it.",
      implement:
        "Table, writer and endpoint done; entries never hold the old or new value of a password.",
      "review-and-fix": "Fixed: the endpoint let an account read another's entries; now checked.",
    },
  },
  {
    key: "release-1-4",
    title: "Release 1.4 to the Play Store",
    project: "android",
    priority: "high",
    kind: "chore",
    tags: ["release"],
    standing: "done",
    initiative: "spring",
    madeDaysAgo: 3,
    endedAt: { daysAgo: 1, time: "17:10" },
    description:
      "Cut version 1.4: bump the version, write the notes and upload the bundle to the internal track.",
    plan: "Bump to 1.4.0 (code 31), write the notes from the merged Tasks and run the Release workflow.",
    definitionOfDone: [
      "The version is 1.4.0.",
      "The release notes list the merged Tasks.",
      "The bundle is on the internal track.",
    ],
    notes: {
      plan: "Notes are drawn from the five Tasks merged since 1.3.",
      implement: "Version bumped, notes in `fastlane/metadata`.",
      "review-and-fix": "Fixed: the version code hadn't moved, which the Play Store refuses.",
    },
  },
  {
    key: "remove-v1",
    title: "Remove the legacy v1 endpoints",
    project: "ledger",
    priority: "low",
    kind: "chore",
    tags: ["api"],
    standing: "dropped",
    madeDaysAgo: 6,
    endedAt: { daysAgo: 3, time: "16:00" },
    description: "Delete the v1 routes now that v2 has been out for a year.",
    plan: "",
    definitionOfDone: [],
  },
  {
    key: "accessibility",
    title: "Accessibility pass on the sign-up form",
    project: "web",
    priority: "normal",
    kind: "feature",
    tags: ["a11y", "accounts"],
    standing: "ready",
    initiative: "accounts",
    madeDaysAgo: 2,
    description:
      "Check the sign-up form with a screen reader and by keyboard, and fix what stops either.",
    plan: "Label every field, announce errors, and make the order of tabbing follow the page.",
    definitionOfDone: [
      "Every field has a label.",
      "An error is announced when it shows.",
      "The form works by keyboard alone.",
    ],
  },
  {
    key: "first-launch-tour",
    title: "Tour of the app on first launch",
    project: "android",
    priority: "normal",
    kind: "feature",
    tags: ["onboarding", "ui"],
    standing: "done",
    archived: true,
    madeDaysAgo: 8,
    endedAt: { daysAgo: 6, time: "16:20" },
    description: "Show three short cards on first launch: log a sighting, browse the map, sync.",
    plan: "Three dismissable cards shown once, remembered in the app's settings.",
    definitionOfDone: ["The tour shows on first launch only.", "It can be skipped from any card."],
    notes: {
      plan: "Kept to three cards so it fits on one hand's worth of swipes.",
      implement: "Cards added with a `seenTour` flag in DataStore.",
      "review-and-fix": "Fixed: the skip button wasn't read out by TalkBack.",
    },
  },
  {
    key: "tablet-layout",
    title: "Two-pane layout on tablets",
    project: "android",
    priority: "low",
    kind: "feature",
    tags: ["ui"],
    standing: "dropped",
    archived: true,
    madeDaysAgo: 9,
    endedAt: { daysAgo: 6, time: "11:00" },
    description: "Show the list and the map side by side on screens 600 dp wide or more.",
    plan: "",
    definitionOfDone: [],
  },
];
