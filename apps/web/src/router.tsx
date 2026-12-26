import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  redirect,
  stripSearchParams,
} from "@tanstack/react-router";
import {
  GITHUB_APP_REGISTRATION_FAILED_PARAMETER,
  GITHUB_SIGN_IN_FAILED_PARAMETER,
  LINK_FAILED_PARAMETER,
  SIGN_IN_FAILED_PARAMETER,
  promptTemplateDomainSchema,
  type BoardFilters,
  type FullStatsRange,
  type PromptTemplateDomain,
  type SystemHealthRange,
} from "@the-office/contracts";
import { isPhoneNow } from "@the-office/ui";
import { OpensFirstSection } from "./shell/section-layout.tsx";
import { RootLayout } from "./shell/root-layout.tsx";
import { AccountPage } from "./surfaces/account/account-page.tsx";
import { AppearanceSection } from "./surfaces/account/appearance-section.tsx";
import { AuthenticatorSection } from "./surfaces/account/authenticator-section.tsx";
import { LinkedIdentitiesSection } from "./surfaces/account/linked-identities-section.tsx";
import { NotificationsSection } from "./surfaces/account/notifications/notifications-section.tsx";
import { PasskeysSection } from "./surfaces/account/passkeys-section.tsx";
import { ProfileSection } from "./surfaces/account/profile-section.tsx";
import { SignedInDevicesSection } from "./surfaces/account/signed-in-devices-section.tsx";
import { BinTab } from "./surfaces/files-spaces/bin/bin-tab.tsx";
import { FilePage } from "./surfaces/files-spaces/file-page/file-page.tsx";
import { FilesSpaceLayout } from "./surfaces/files-spaces/files-space-layout.tsx";
import { FilesSpacesHome, FilesSpacesPage } from "./surfaces/files-spaces/files-spaces-page.tsx";
import { folderSearchOf, historySearchOf } from "./surfaces/files-spaces/files-spaces-search.ts";
import { FolderView } from "./surfaces/files-spaces/folder-view.tsx";
import { HistoryTab } from "./surfaces/files-spaces/history/history-tab.tsx";
import { LiveViewPage } from "./surfaces/live-view/live-view-page.tsx";
import { statsRangeOf } from "./surfaces/stats/full-stats.tsx";
import { StatsPage } from "./surfaces/stats/stats-page.tsx";
import { healthRangeOf, SystemHealthPage } from "./surfaces/stats/system-health.tsx";
import { NowPage } from "./surfaces/now/now-page.tsx";
import { AuthorityTab } from "./surfaces/people/authority-tab.tsx";
import { OverviewTab } from "./surfaces/people/overview-tab.tsx";
import { PeoplePage } from "./surfaces/people/people-page.tsx";
import { ConversationsTab } from "./surfaces/people/conversations-tab.tsx";
import { MemoryTab } from "./surfaces/people/memory-tab.tsx";
import { PersonPage } from "./surfaces/people/person-page.tsx";
import { HireFromScratchPage, RoleCardEditPage } from "./surfaces/people/role-card-form.tsx";
import { RoleCardTab } from "./surfaces/people/role-card-tab.tsx";
import { WorkTab } from "./surfaces/people/work-tab.tsx";
import { ProjectFilesSection } from "./surfaces/projects/files-section.tsx";
import { projectFilesSearchOf } from "./surfaces/projects/files-search.ts";
import { ProjectPage } from "./surfaces/projects/project-page.tsx";
import {
  ProjectAppearanceSection,
  ProjectCiSection,
  ProjectCommandsSection,
  ProjectDevicesSection,
  ProjectEnvironmentSection,
  ProjectFeaturesSection,
  ProjectIssuesSection,
  ProjectRunEnvironmentSection,
  ProjectEngineSection,
  ProjectProjectSpaceSection,
  ProjectServerValuesSection,
  ProjectSkillsSection,
  ProjectTestTargetsSection,
} from "./surfaces/projects/project-sections.tsx";
import { ProjectOverviewSection } from "./surfaces/projects/overview/overview-section.tsx";
import { NoProjectOpen, ProjectsPage } from "./surfaces/projects/projects-page.tsx";
import { EnginesSection } from "./surfaces/settings/engines/engines-section.tsx";
import { FilesSpacesSection } from "./surfaces/settings/files-spaces/files-spaces-section.tsx";
import { FirstRunSetupPage } from "./surfaces/settings/first-run-setup/first-run-setup-page.tsx";
import {
  firstRunSetupStepOf,
  type FirstRunSetupStep,
} from "./surfaces/settings/first-run-setup/first-run-setup-steps.ts";
import { InstalledAppCommandsTab } from "./surfaces/projects/installed-apps/commands-tab.tsx";
import { InstalledAppPage } from "./surfaces/projects/installed-apps/installed-app-page.tsx";
import { ProjectInstalledAppsSection } from "./surfaces/projects/installed-apps/installed-apps-section.tsx";
import { InstalledAppLogsTab } from "./surfaces/projects/installed-apps/logs-tab.tsx";
import { InstalledAppNotesTab } from "./surfaces/projects/installed-apps/notes-tab.tsx";
import { InstalledAppPermissionsTab } from "./surfaces/projects/installed-apps/permissions-tab.tsx";
import { InstalledAppOverviewTab } from "./surfaces/projects/installed-apps/overview-tab.tsx";
import { InstalledAppRecordTab } from "./surfaces/projects/installed-apps/record-tab.tsx";
import { InstalledAppServerSetupTab } from "./surfaces/projects/installed-apps/server-setup-tab.tsx";
import { McpServersSection } from "./surfaces/settings/mcp-servers/mcp-servers-section.tsx";
import { OfficeIdentitySection } from "./surfaces/settings/office-identity/office-identity-section.tsx";
import { UpdatesSection } from "./surfaces/settings/updates/updates-section.tsx";
import { DutiesSection } from "./surfaces/settings/duties/duties-section.tsx";
import {
  NewServerPage,
  NoServerOpen,
  ServerPage,
  ServersPage,
} from "./surfaces/servers/servers-page.tsx";
import { AccessTab } from "./surfaces/tool-shelf/access-tab.tsx";
import { DataTab } from "./surfaces/tool-shelf/data-tab.tsx";
import { OpenToolPage } from "./surfaces/tool-shelf/open-tool-page.tsx";
import { ToolRecordTab } from "./surfaces/tool-shelf/record-tab.tsx";
import { RemovedToolsPage } from "./surfaces/tool-shelf/removed-tools-page.tsx";
import { ToolShelfPage } from "./surfaces/tool-shelf/tool-shelf-page.tsx";
import { ToolTab } from "./surfaces/tool-shelf/tool-tab.tsx";
import { VersionsTab } from "./surfaces/tool-shelf/versions-tab.tsx";
import { SigningInSection } from "./surfaces/settings/signing-in/signing-in-section.tsx";
import { TelemetrySection } from "./surfaces/settings/telemetry/telemetry-section.tsx";
import { ToolShelfSection } from "./surfaces/settings/tool-shelf/tool-shelf-section.tsx";
import { UsersSection } from "./surfaces/settings/users/users-section.tsx";
import { DropReasonsSection } from "./surfaces/settings/drop-reasons/drop-reasons-section.tsx";
import { OfficeInstructionsSection } from "./surfaces/settings/office-instructions/office-instructions-section.tsx";
import { PromptTemplatesSection } from "./surfaces/settings/prompt-templates/prompt-templates-section.tsx";
import { OfficeLimitsSection } from "./surfaces/settings/office-limits/office-limits-section.tsx";
import { officeLimitsSearchOf } from "./surfaces/settings/office-limits/office-limits-tabs.ts";
import { SettingsPage } from "./surfaces/settings/settings-page.tsx";
import { CodePage } from "./surfaces/sign-in/code-page.tsx";
import { SignInPage } from "./surfaces/sign-in/sign-in-page.tsx";
import { ProjectActionsSection } from "./surfaces/projects/actions/project-actions-section.tsx";
import { ProjectRoutinesSection } from "./surfaces/projects/routines/project-routines-section.tsx";
import { ProjectPipelinesSection } from "./surfaces/projects/pipelines/project-pipelines-section.tsx";
import { PipelinesSection } from "./surfaces/settings/pipelines/pipelines-section.tsx";
import { proposalSearchOf } from "./shell/conversation/proposal-search.ts";
import { pipelineSearchOf } from "./shell/pipelines/pipeline-search.ts";
import { SkillsSection } from "./surfaces/settings/skills/skills-section.tsx";
import { ArchivedPage } from "./surfaces/work/archived-page.tsx";
import { archivedSearchOf, pageOf, type ArchivedSearch } from "./surfaces/work/archive-words.ts";
import { Board } from "./surfaces/work/board.tsx";
import { boardFiltersOf } from "./surfaces/work/board-filters.ts";
import { boardGroupingOf, type BoardGrouping } from "./surfaces/work/board-grouping.ts";
import { IdeasPage } from "./surfaces/work/ideas-page.tsx";
import { InitiativePage } from "./surfaces/work/initiative-page.tsx";
import {
  initiativesFiltersOf,
  type InitiativesFilters,
} from "./surfaces/work/initiative-columns.ts";
import { InitiativesBoard } from "./surfaces/work/initiatives-board.tsx";
import { ExperimentPage } from "./surfaces/work/experiment-page.tsx";
import { ExperimentsPage } from "./surfaces/work/experiments-page.tsx";
import { RoadmapPage } from "./surfaces/work/roadmap-page.tsx";
import { RoadmapsPage } from "./surfaces/work/roadmaps-page.tsx";
import { CiRunsPage } from "./surfaces/work/ci-runs-page.tsx";
import { DaysPage } from "./surfaces/work/days-page.tsx";
import { PullRequestsPage } from "./surfaces/work/pull-requests-page.tsx";
import { recordTabOf, type RecordTab } from "./shell/work/record-tab.ts";
import { TaskPage } from "./surfaces/work/task-page.tsx";
import { WorkPage } from "./surfaces/work/work-page.tsx";

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface StaticDataRouteOption {
    /** The page's title, shown in the top bar. */
    readonly title?: string;
  }
}

/**
 * What opens from any address (spec §4): the Needs you panel, the Activity panel, and the chat
 * drawer on a person, by their Role's key, and a Thread, which the shell takes out of the address as
 * it opens.
 */
export interface OverPageSearch {
  readonly chat?: string;
  readonly thread?: string;
  readonly needsYou?: true;
  readonly activity?: true;
}

// The sign-in page opens bare, every other page in the shell (`RootLayout`).
const rootRoute = createRootRoute({
  component: RootLayout,
  validateSearch: (search: Record<string, unknown>): OverPageSearch => ({
    ...(typeof search["chat"] === "string" && { chat: search["chat"] }),
    ...(typeof search["thread"] === "string" && { thread: search["thread"] }),
    ...(search["needsYou"] === true && { needsYou: true as const }),
    ...(search["activity"] === true && { activity: true as const }),
  }),
  // Like the click-through, an address that names no page opens Now.
  notFoundComponent: () => <Navigate to="/now" replace />,
});

/**
 * Where the sign-in page returns to once signed in, a path of this app with its query, and why
 * Continue with a provider didn't sign in, when it came back refused.
 */
export interface SignInSearch {
  readonly returnTo?: string;
  readonly [SIGN_IN_FAILED_PARAMETER]?: string;
}

// Outside the shell, the one page shown before signing in (spec §2.10); at first run it creates the
// first user instead.
const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "sign-in",
  component: SignInPage,
  validateSearch: (search: Record<string, unknown>): SignInSearch => ({
    ...(typeof search["returnTo"] === "string" && { returnTo: search["returnTo"] }),
    ...(typeof search[SIGN_IN_FAILED_PARAMETER] === "string" && {
      [SIGN_IN_FAILED_PARAMETER]: search[SIGN_IN_FAILED_PARAMETER],
    }),
  }),
  staticData: { title: "Sign in" },
});

// After a sign-in that needs the authenticator code, outside the shell too (spec §2.10).
const signInCodeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "sign-in/code",
  component: CodePage,
  validateSearch: (search: Record<string, unknown>): SignInSearch =>
    typeof search["returnTo"] === "string" ? { returnTo: search["returnTo"] } : {},
  staticData: { title: "Authenticator code" },
});

// The signed-in user's own: their profile, password, authenticator, appearance, Notifications
// settings, passkeys, linked identities and signed-in devices.
const accountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "account",
  component: AccountPage,
  staticData: { title: "Account" },
});

// The account opens at its first section.
const accountHomeRoute = createRoute({
  getParentRoute: () => accountRoute,
  path: "/",
  beforeLoad: () => {
    if (!isPhoneNow()) {
      throw redirect({ to: "/account/profile", replace: true });
    }
  },
  component: () => <OpensFirstSection to="/account/profile" />,
});

const accountProfileRoute = createRoute({
  getParentRoute: () => accountRoute,
  path: "profile",
  component: ProfileSection,
  staticData: { title: "Account" },
});

const accountAuthenticatorRoute = createRoute({
  getParentRoute: () => accountRoute,
  path: "authenticator",
  component: AuthenticatorSection,
  staticData: { title: "Account" },
});

const accountAppearanceRoute = createRoute({
  getParentRoute: () => accountRoute,
  path: "appearance",
  component: AppearanceSection,
  staticData: { title: "Account" },
});

const accountNotificationsRoute = createRoute({
  getParentRoute: () => accountRoute,
  path: "notifications",
  component: NotificationsSection,
  staticData: { title: "Account" },
});

const accountPasskeysRoute = createRoute({
  getParentRoute: () => accountRoute,
  path: "passkeys",
  component: PasskeysSection,
  staticData: { title: "Account" },
});

/** Why linking an identity didn't work, when the provider's trip back came refused. */
export interface LinkedIdentitiesSearch {
  readonly [LINK_FAILED_PARAMETER]?: string;
}

const accountLinkedIdentitiesRoute = createRoute({
  getParentRoute: () => accountRoute,
  path: "linked-identities",
  component: LinkedIdentitiesSection,
  validateSearch: (search: Record<string, unknown>): LinkedIdentitiesSearch =>
    typeof search[LINK_FAILED_PARAMETER] === "string"
      ? { [LINK_FAILED_PARAMETER]: search[LINK_FAILED_PARAMETER] }
      : {},
  staticData: { title: "Account" },
});

const accountSignedInDevicesRoute = createRoute({
  getParentRoute: () => accountRoute,
  path: "signed-in-devices",
  component: SignedInDevicesSection,
  staticData: { title: "Account" },
});

// Now is home (spec §4).
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/now", replace: true });
  },
});

const nowRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "now",
  component: NowPage,
  staticData: { title: "Now" },
});

const workRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "work",
  component: WorkPage,
  staticData: { title: "Work" },
});

const boardRoute = createRoute({
  getParentRoute: () => workRoute,
  path: "/",
  component: Board,
  validateSearch: (search: Record<string, unknown>): BoardFilters & BoardGrouping => ({
    ...boardFiltersOf(search),
    ...boardGroupingOf(search),
  }),
  // The router keeps keys validateSearch leaves out, so an old address's Tags need removing here.
  search: {
    middlewares: [stripSearchParams<BoardFilters & BoardGrouping & { tags?: unknown }>(["tags"])],
  },
  staticData: { title: "Work" },
});

/** Ideas, scrolled to the one a link points to, such as one mentioned in a chat. */
export interface IdeasSearch {
  readonly idea?: string;
}

const ideasRoute = createRoute({
  getParentRoute: () => workRoute,
  path: "ideas",
  component: IdeasPage,
  validateSearch: (search: Record<string, unknown>): IdeasSearch => ({
    ...(typeof search["idea"] === "string" && { idea: search["idea"] }),
  }),
  staticData: { title: "Work" },
});

const initiativesRoute = createRoute({
  getParentRoute: () => workRoute,
  path: "initiatives",
  component: InitiativesBoard,
  validateSearch: (search: Record<string, unknown>): InitiativesFilters =>
    initiativesFiltersOf(search),
  staticData: { title: "Work" },
});

const experimentsRoute = createRoute({
  getParentRoute: () => workRoute,
  path: "experiments",
  component: ExperimentsPage,
  staticData: { title: "Work" },
});

// An Experiment's page, outside Work's section pages as a Roadmap's is, so it names itself.
const experimentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "work/experiments/$experimentId",
  component: ExperimentPage,
  // Until the Experiment is read; the page then names it.
  staticData: { title: "Work" },
});

// An open try is the same page, which reads the number itself and so stays as another opens.
const experimentTryRoute = createRoute({
  getParentRoute: () => experimentRoute,
  path: "tries/$tryNumber",
  staticData: { title: "Work" },
});

const roadmapsRoute = createRoute({
  getParentRoute: () => workRoute,
  path: "roadmaps",
  component: RoadmapsPage,
  staticData: { title: "Work" },
});

// A Roadmap's page, outside Work's section pages as an Initiative's is, so it names itself.
const roadmapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "work/roadmaps/$roadmapId",
  component: RoadmapPage,
  // Until the Roadmap is read; the page then names it.
  staticData: { title: "Work" },
});

const archivedRoute = createRoute({
  getParentRoute: () => workRoute,
  path: "archived",
  component: ArchivedPage,
  validateSearch: (search: Record<string, unknown>): ArchivedSearch => archivedSearchOf(search),
  staticData: { title: "Work" },
});

const pullRequestsRoute = createRoute({
  getParentRoute: () => workRoute,
  path: "pull-requests",
  component: PullRequestsPage,
  staticData: { title: "Work" },
});

/** Work › CI runs' address: the page, from 2, left out for the first. */
interface CiRunsSearch {
  readonly page?: number;
}

const ciRunsRoute = createRoute({
  getParentRoute: () => workRoute,
  path: "ci",
  component: CiRunsPage,
  validateSearch: (search: Record<string, unknown>): CiRunsSearch => {
    const page = pageOf(search);
    return page === undefined ? {} : { page };
  },
  staticData: { title: "Work" },
});

/** Days, at the day `?day=YYYY-MM-DD` names; today when it is left out. */
export interface DaysSearch {
  readonly day?: string;
}

const daysRoute = createRoute({
  getParentRoute: () => workRoute,
  path: "days",
  component: DaysPage,
  validateSearch: (search: Record<string, unknown>): DaysSearch =>
    typeof search["day"] === "string" ? { day: search["day"] } : {},
  staticData: { title: "Work" },
});

/**
 * An Initiative's page, showing one of its Threads first, as a Task's page does; a Decision's or a
 * Proposal's link also lands on its card in that Thread, and a test instance's on its row in the
 * Test instances fold.
 */
export interface InitiativeSearch {
  readonly initiativeThread?: string;
  readonly decision?: string;
  readonly proposal?: string;
  readonly testInstance?: string;
}

/** A test instance's row to open the Test instances fold at, by its id. */
export interface TestInstanceSearch {
  readonly testInstance?: string;
}

function testInstanceSearchOf(search: Record<string, unknown>): TestInstanceSearch {
  return typeof search["testInstance"] === "string" ? { testInstance: search["testInstance"] } : {};
}

/** An Action run whose log is open in its Action's History, by its id. */
export interface ActionRunSearch {
  readonly run?: string;
}

function actionRunSearchOf(search: Record<string, unknown>): ActionRunSearch {
  return typeof search["run"] === "string" ? { run: search["run"] } : {};
}

/** What an open Installed app's address may add: the run its window shows. */
export interface InstalledAppSearch {
  readonly run?: string;
}

function installedAppSearchOf(search: Record<string, unknown>): InstalledAppSearch {
  return typeof search["run"] === "string" ? { run: search["run"] } : {};
}

// An Initiative's page, at the path its links name (`recordPath`), outside Work's section pages as a Task's is.
const initiativeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "work/initiatives/$initiativeId",
  component: InitiativePage,
  validateSearch: (search: Record<string, unknown>): InitiativeSearch => ({
    ...(typeof search["initiativeThread"] === "string" && {
      initiativeThread: search["initiativeThread"],
    }),
    ...(typeof search["decision"] === "string" && { decision: search["decision"] }),
    ...(typeof search["proposal"] === "string" && { proposal: search["proposal"] }),
    ...testInstanceSearchOf(search),
  }),
  // Until the Initiative is read; the page then names it.
  staticData: { title: "Work" },
});

/**
 * A Task's page, showing one of its Threads first, as one opened from a person's page, and a tab
 * of its record instead of Overview; a Decision's or a Proposal's link also scrolls to its card.
 */
export interface TaskSearch {
  readonly taskThread?: string;
  readonly recordTab?: RecordTab;
  readonly decision?: string;
  readonly proposal?: string;
}

// A Task's page, in Work; the rail marks Work while it is open.
const taskRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "tasks/$taskId",
  component: TaskPage,
  validateSearch: (search: Record<string, unknown>): TaskSearch => {
    const recordTab = recordTabOf(search["recordTab"]);
    return {
      ...(typeof search["taskThread"] === "string" && { taskThread: search["taskThread"] }),
      ...(recordTab !== undefined && { recordTab }),
      ...(typeof search["decision"] === "string" && { decision: search["decision"] }),
      ...(typeof search["proposal"] === "string" && { proposal: search["proposal"] }),
    };
  },
  // Until the Task is read; the page then names it.
  staticData: { title: "Work" },
});

const peopleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "people",
  component: PeoplePage,
  staticData: { title: "People" },
});

// A person's page, keyed by their Role's key: one person fills each Role.
const personRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "people/$roleKey",
  component: PersonPage,
  // Until the person is read; the page then names them.
  staticData: { title: "People" },
});

const personOverviewRoute = createRoute({
  getParentRoute: () => personRoute,
  path: "/",
  component: OverviewTab,
  staticData: { title: "People" },
});

const personWorkRoute = createRoute({
  getParentRoute: () => personRoute,
  path: "work",
  component: WorkTab,
  staticData: { title: "People" },
});

const conversationsRoute = createRoute({
  getParentRoute: () => personRoute,
  path: "conversations",
  component: ConversationsTab,
  staticData: { title: "People" },
});

const memoryRoute = createRoute({
  getParentRoute: () => personRoute,
  path: "memory",
  component: MemoryTab,
  staticData: { title: "People" },
});

const roleCardRoute = createRoute({
  getParentRoute: () => personRoute,
  path: "role",
  component: RoleCardTab,
  staticData: { title: "People" },
});

const roleCardEditRoute = createRoute({
  getParentRoute: () => personRoute,
  path: "role/edit",
  component: RoleCardEditPage,
  staticData: { title: "People" },
});

/** Hiring from scratch, or from a Proposal's card the user edits before hiring. */
export interface HireSearch {
  readonly proposal?: string;
}

// Outside "people/", where a Role's key could be any word.
const hireFromScratchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "hire",
  component: HireFromScratchPage,
  validateSearch: (search: Record<string, unknown>): HireSearch => ({
    ...(typeof search["proposal"] === "string" && { proposal: search["proposal"] }),
  }),
  staticData: { title: "People" },
});

// Outside "people/" too, where a Role's key could be "authority".
const authorityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "authority",
  component: AuthorityTab,
  staticData: { title: "People" },
});

// The Projects list beside the open Project, which is its child.
const projectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "projects",
  component: ProjectsPage,
  staticData: { title: "Projects" },
});

const projectsHomeRoute = createRoute({
  getParentRoute: () => projectsRoute,
  path: "/",
  component: NoProjectOpen,
  staticData: { title: "Projects" },
});

// The Servers list beside the open Server or the new form, which are its children.
const serversRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "servers",
  component: ServersPage,
  staticData: { title: "Servers" },
});

const serversHomeRoute = createRoute({
  getParentRoute: () => serversRoute,
  path: "/",
  component: NoServerOpen,
  staticData: { title: "Servers" },
});

// Its own static segment, so "new" never reads as a Server's id.
const newServerRoute = createRoute({
  getParentRoute: () => serversRoute,
  path: "new",
  component: NewServerPage,
  staticData: { title: "Servers" },
});

const serverRoute = createRoute({
  getParentRoute: () => serversRoute,
  path: "$serverId",
  component: ServerPage,
  staticData: { title: "Servers" },
});

const toolShelfRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "tools",
  component: ToolShelfPage,
  staticData: { title: "Tool shelf" },
});

// Its own static segment, so "removed" never reads as a tool's id.
const removedToolsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "tools/removed",
  component: RemovedToolsPage,
  staticData: { title: "Tool shelf" },
});

/** What an open tool's address may add: the version whose review is open. */
export interface OpenToolSearch {
  readonly review?: number;
}

const openToolRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "tools/$toolId",
  component: OpenToolPage,
  validateSearch: ({ review }: Record<string, unknown>): OpenToolSearch =>
    typeof review === "number" && Number.isInteger(review) ? { review } : {},
  staticData: { title: "Tool shelf" },
});

const toolTabRoute = createRoute({
  getParentRoute: () => openToolRoute,
  path: "/",
  component: ToolTab,
  staticData: { title: "Tool shelf" },
});

const toolVersionsRoute = createRoute({
  getParentRoute: () => openToolRoute,
  path: "versions",
  component: VersionsTab,
  staticData: { title: "Tool shelf" },
});

const toolRecordRoute = createRoute({
  getParentRoute: () => openToolRoute,
  path: "record",
  component: ToolRecordTab,
  staticData: { title: "Tool shelf" },
});

// The entry open on the Record tab, which reads it from the address itself.
const toolRecordEntryRoute = createRoute({
  getParentRoute: () => toolRecordRoute,
  path: "$entryId",
  staticData: { title: "Tool shelf" },
});

const toolAccessRoute = createRoute({
  getParentRoute: () => openToolRoute,
  path: "access",
  component: AccessTab,
  staticData: { title: "Tool shelf" },
});

const toolDataRoute = createRoute({
  getParentRoute: () => openToolRoute,
  path: "data",
  component: DataTab,
  staticData: { title: "Tool shelf" },
});

/** Stats' Tokens and cost, its full stats over the range named, 7 d when none is (spec 2.11). */
export interface StatsSearch {
  readonly range?: FullStatsRange;
}

const statsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "stats",
  component: StatsPage,
  validateSearch: (search: Record<string, unknown>): StatsSearch => {
    const range = statsRangeOf(search["range"]);
    return range === "7d" ? {} : { range };
  },
  staticData: { title: "Stats" },
});

/** Stats' System health, over the range named, 1 h when none is (spec 2.11, System health). */
export interface SystemHealthSearch {
  readonly range?: SystemHealthRange;
}

const systemHealthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "stats/system-health",
  component: SystemHealthPage,
  validateSearch: (search: Record<string, unknown>): SystemHealthSearch => {
    const range = healthRangeOf(search["range"]);
    return range === "1h" ? {} : { range };
  },
  staticData: { title: "Stats" },
});

// The Places column beside the open Files space, which is its child (screens/files-spaces.md).
const filesSpacesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "files-spaces",
  component: FilesSpacesPage,
  staticData: { title: "Files spaces" },
});

const filesSpacesHomeRoute = createRoute({
  getParentRoute: () => filesSpacesRoute,
  path: "/",
  component: FilesSpacesHome,
  staticData: { title: "Files spaces" },
});

const filesSpaceRoute = createRoute({
  getParentRoute: () => filesSpacesRoute,
  path: "$filesSpaceId",
  component: FilesSpaceLayout,
  staticData: { title: "Files spaces" },
});

const filesSpaceRootFolderRoute = createRoute({
  getParentRoute: () => filesSpaceRoute,
  path: "/",
  component: FolderView,
  validateSearch: folderSearchOf,
  staticData: { title: "Files spaces" },
});

const filesSpaceFolderRoute = createRoute({
  getParentRoute: () => filesSpaceRoute,
  path: "folders/$folderId",
  component: FolderView,
  validateSearch: folderSearchOf,
  staticData: { title: "Files spaces" },
});

const filesSpaceFileRoute = createRoute({
  getParentRoute: () => filesSpaceRoute,
  path: "files/$fileId",
  component: FilePage,
  staticData: { title: "Files spaces" },
});

const filesSpaceBinRoute = createRoute({
  getParentRoute: () => filesSpaceRoute,
  path: "bin",
  component: BinTab,
  staticData: { title: "Files spaces" },
});

const filesSpaceHistoryRoute = createRoute({
  getParentRoute: () => filesSpaceRoute,
  path: "history",
  component: HistoryTab,
  validateSearch: historySearchOf,
  staticData: { title: "Files spaces" },
});

const liveViewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "live-view",
  component: LiveViewPage,
  staticData: { title: "Live view" },
});

// Activity was a page before it was a panel over any page; its address opens the panel on Now.
const activityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "activity",
  beforeLoad: () => {
    throw redirect({ to: "/now", search: { activity: true }, replace: true });
  },
});

const projectRoute = createRoute({
  getParentRoute: () => projectsRoute,
  path: "$projectId",
  component: ProjectPage,
  // Until the Project is read; the page then names it.
  staticData: { title: "Projects" },
});

// At the Project's bare address, no redirect: one would drop a link's ?chat=…&thread=… before the
// shell takes them in.
const projectOverviewRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "/",
  component: ProjectOverviewSection,
  staticData: { title: "Projects" },
});

// The Project's files; the address names the branch and the file or folder, so a link reopens them.
const projectFilesRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "files",
  component: ProjectFilesSection,
  validateSearch: projectFilesSearchOf,
  staticData: { title: "Projects" },
});

const projectCommandsRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "commands",
  component: ProjectCommandsSection,
  staticData: { title: "Projects" },
});

const projectEnvironmentRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "environment",
  component: ProjectEnvironmentSection,
  staticData: { title: "Projects" },
});

// The Project's default and its own Pipelines; an open Project Pipeline has its address.
const projectPipelinesRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "pipelines",
  component: ProjectPipelinesSection,
  staticData: { title: "Projects" },
});

const projectPipelineRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "pipelines/$projectPipelineId",
  component: ProjectPipelinesSection,
  validateSearch: pipelineSearchOf,
  staticData: { title: "Projects" },
});

const projectIssuesRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "issues",
  component: ProjectIssuesSection,
  staticData: { title: "Projects" },
});

const projectCiRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "ci",
  component: ProjectCiSection,
  staticData: { title: "Projects" },
});

const projectRunEnvironmentRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "run-environment",
  component: ProjectRunEnvironmentSection,
  staticData: { title: "Projects" },
});

const projectDevicesRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "devices",
  component: ProjectDevicesSection,
  staticData: { title: "Projects" },
});

// The Project's test targets; a test instance's link opens its row in the Test instances fold.
const projectTestTargetsRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "test-targets",
  component: ProjectTestTargetsSection,
  validateSearch: testInstanceSearchOf,
  staticData: { title: "Projects" },
});

// The Project's Actions; an open Action has its address.
const projectActionsRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "actions",
  component: ProjectActionsSection,
  staticData: { title: "Projects" },
});

// An open Action's History; `?run=<id>` (an Action run Notification's link) opens that run's log.
const projectActionRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "actions/$actionKey",
  component: ProjectActionsSection,
  validateSearch: actionRunSearchOf,
  staticData: { title: "Projects" },
});

// The Project's Routines; an open one has its address.
const projectRoutinesRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "routines",
  component: ProjectRoutinesSection,
  staticData: { title: "Projects" },
});

const projectRoutineRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "routines/$routineId",
  component: ProjectRoutinesSection,
  staticData: { title: "Projects" },
});

// The Project's Installed apps; an open one stands alone, its tabs addresses of their own.
const projectInstalledAppsRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "installed-apps",
  component: ProjectInstalledAppsSection,
  staticData: { title: "Projects" },
});

// `?run=<id>` opens a run of the app over any of its tabs.
const projectInstalledAppRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "installed-apps/$installedAppId",
  component: InstalledAppPage,
  validateSearch: installedAppSearchOf,
  staticData: { title: "Projects" },
});

const installedAppOverviewRoute = createRoute({
  getParentRoute: () => projectInstalledAppRoute,
  path: "/",
  component: InstalledAppOverviewTab,
  staticData: { title: "Projects" },
});

const installedAppLogsRoute = createRoute({
  getParentRoute: () => projectInstalledAppRoute,
  path: "logs",
  component: InstalledAppLogsTab,
  staticData: { title: "Projects" },
});

const installedAppRecordRoute = createRoute({
  getParentRoute: () => projectInstalledAppRoute,
  path: "record",
  component: InstalledAppRecordTab,
  staticData: { title: "Projects" },
});

const installedAppCommandsRoute = createRoute({
  getParentRoute: () => projectInstalledAppRoute,
  path: "commands",
  component: InstalledAppCommandsTab,
  staticData: { title: "Projects" },
});

const installedAppNotesRoute = createRoute({
  getParentRoute: () => projectInstalledAppRoute,
  path: "notes",
  component: InstalledAppNotesTab,
  staticData: { title: "Projects" },
});

const installedAppPermissionsRoute = createRoute({
  getParentRoute: () => projectInstalledAppRoute,
  path: "permissions",
  component: InstalledAppPermissionsTab,
  staticData: { title: "Projects" },
});

const installedAppServerSetupRoute = createRoute({
  getParentRoute: () => projectInstalledAppRoute,
  path: "server-setup",
  component: InstalledAppServerSetupTab,
  staticData: { title: "Projects" },
});

const projectEngineRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "engine",
  component: ProjectEngineSection,
  staticData: { title: "Projects" },
});

const projectSkillsRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "skills",
  component: ProjectSkillsSection,
  staticData: { title: "Projects" },
});

const projectServerValuesRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "server-values",
  component: ProjectServerValuesSection,
  staticData: { title: "Projects" },
});

const projectProjectSpaceRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "project-space",
  component: ProjectProjectSpaceSection,
  staticData: { title: "Projects" },
});

const projectFeaturesRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "features",
  component: ProjectFeaturesSection,
  staticData: { title: "Projects" },
});

const projectAppearanceRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: "appearance",
  component: ProjectAppearanceSection,
  staticData: { title: "Projects" },
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "settings",
  component: SettingsPage,
  staticData: { title: "Settings" },
});

// Settings opens at its first section.
const settingsHomeRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/",
  beforeLoad: () => {
    if (!isPhoneNow()) {
      throw redirect({ to: "/settings/pipelines", replace: true });
    }
  },
  component: () => <OpensFirstSection to="/settings/pipelines" />,
});

// The library opens at its first Pipeline; a Pipeline of its own has its address.
const settingsPipelinesRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "pipelines",
  component: PipelinesSection,
  validateSearch: proposalSearchOf,
  staticData: { title: "Settings" },
});

const settingsPipelineRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "pipelines/$pipelineId",
  component: PipelinesSection,
  validateSearch: pipelineSearchOf,
  staticData: { title: "Settings" },
});

// Its own static segment, so a Stage template's id never reads as a Pipeline's. Without an id the
// Stage templates tab opens at its first template.
const settingsStageTemplatesRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "pipelines/stage-templates",
  component: PipelinesSection,
  validateSearch: proposalSearchOf,
  staticData: { title: "Settings" },
});

const settingsStageTemplateRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "pipelines/stage-templates/$stageTemplateId",
  component: PipelinesSection,
  validateSearch: proposalSearchOf,
  staticData: { title: "Settings" },
});

const settingsDutiesRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "duties",
  component: DutiesSection,
  staticData: { title: "Settings" },
});

const settingsSkillsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "skills",
  component: SkillsSection,
  staticData: { title: "Settings" },
});

const settingsMcpServersRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "mcp-servers",
  component: McpServersSection,
  staticData: { title: "Settings" },
});

const settingsEnginesRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "engines",
  component: EnginesSection,
  staticData: { title: "Settings" },
});

// Opens at its first Files space, or at the new form while there is none.
const settingsFilesSpacesRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "files-spaces",
  component: () => <FilesSpacesSection />,
  staticData: { title: "Settings" },
});

// Its own static segment, so "new" never reads as a Files space's id.
const settingsNewFilesSpaceRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "files-spaces/new",
  component: () => <FilesSpacesSection making />,
  staticData: { title: "Settings" },
});

const settingsFilesSpaceRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "files-spaces/$filesSpaceId",
  component: () => <FilesSpacesSection />,
  staticData: { title: "Settings" },
});

const settingsToolShelfRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "tool-shelf",
  component: ToolShelfSection,
  staticData: { title: "Settings" },
});

/** Where GitHub's return lands Settings › Office identity, with why registering or signing in failed. */
export interface OfficeIdentitySearch {
  readonly [GITHUB_APP_REGISTRATION_FAILED_PARAMETER]?: string;
  readonly [GITHUB_SIGN_IN_FAILED_PARAMETER]?: string;
}

function officeIdentitySearchOf(search: Record<string, unknown>): OfficeIdentitySearch {
  const registrationFailed = search[GITHUB_APP_REGISTRATION_FAILED_PARAMETER];
  const signInFailed = search[GITHUB_SIGN_IN_FAILED_PARAMETER];
  return {
    ...(typeof registrationFailed === "string" && {
      [GITHUB_APP_REGISTRATION_FAILED_PARAMETER]: registrationFailed,
    }),
    ...(typeof signInFailed === "string" && { [GITHUB_SIGN_IN_FAILED_PARAMETER]: signInFailed }),
  };
}

// While First-run setup is open, `RootLayout` sends this page, GitHub's fixed return, to its GitHub
// step with the same parameters.
const settingsOfficeIdentityRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "office-identity",
  component: OfficeIdentitySection,
  validateSearch: officeIdentitySearchOf,
  staticData: { title: "Settings" },
});

const settingsOfficeLimitsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "office-limits",
  component: OfficeLimitsSection,
  validateSearch: officeLimitsSearchOf,
  staticData: { title: "Settings" },
});

const settingsOfficeInstructionsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "office-instructions",
  component: OfficeInstructionsSection,
  staticData: { title: "Settings" },
});

/** The Prompt templates tab and template shown, so a link or a reload opens the same one. */
export interface PromptTemplatesSearch {
  readonly domain?: PromptTemplateDomain;
  readonly template?: string;
}

const settingsPromptTemplatesRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "prompt-templates",
  component: PromptTemplatesSection,
  validateSearch: (search: Record<string, unknown>): PromptTemplatesSearch => {
    const domain = promptTemplateDomainSchema.safeParse(search.domain);
    return {
      ...(domain.success && { domain: domain.data }),
      ...(typeof search.template === "string" && { template: search.template }),
    };
  },
  staticData: { title: "Settings" },
});

const settingsDropReasonsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "drop-reasons",
  component: DropReasonsSection,
  staticData: { title: "Settings" },
});

const settingsUpdatesRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "updates",
  component: UpdatesSection,
  staticData: { title: "Settings" },
});

const settingsUsersRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "users",
  component: UsersSection,
  staticData: { title: "Settings" },
});

const settingsSigningInRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "signing-in",
  component: SigningInSection,
  staticData: { title: "Settings" },
});

const settingsTelemetryRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "telemetry",
  component: TelemetrySection,
  staticData: { title: "Settings" },
});

/**
 * First-run setup's step shown, the first when none, with GitHub's return parameters on its GitHub
 * step.
 */
export interface FirstRunSetupSearch extends OfficeIdentitySearch {
  readonly step?: FirstRunSetupStep;
}

// After the first user, signed in but outside the shell (`RootLayout`): the basics, each skippable.
// Every signed-in page comes here while they are open, and here goes home once they are closed.
const firstRunSetupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "setup",
  component: FirstRunSetupPage,
  validateSearch: (search: Record<string, unknown>): FirstRunSetupSearch => {
    const step = firstRunSetupStepOf(search["step"]);
    return { ...(step !== undefined && { step }), ...officeIdentitySearchOf(search) };
  },
  staticData: { title: "First-run setup" },
});

// Palette and density are each user's own since users came (spec §2.10): an old link lands there.
const settingsAppearanceRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "appearance",
  beforeLoad: () => {
    throw redirect({ to: "/account/appearance", replace: true });
  },
});

// Notifications settings are each user's own (spec §2.10): an old link lands there. Kept for one
// release, then removed.
const settingsNotificationsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "notifications",
  beforeLoad: () => {
    throw redirect({ to: "/account/notifications", replace: true });
  },
});

// Servers left Settings for a surface of their own: old links lead there.
const settingsServersRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "servers",
  beforeLoad: () => {
    throw redirect({ to: "/servers", replace: true });
  },
});

const settingsNewServerRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "servers/new",
  beforeLoad: () => {
    throw redirect({ to: "/servers/new", replace: true });
  },
});

const settingsServerRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "servers/$serverId",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/servers/$serverId", params, replace: true });
  },
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    signInRoute,
    signInCodeRoute,
    firstRunSetupRoute,
    accountRoute.addChildren([
      accountHomeRoute,
      accountProfileRoute,
      accountAuthenticatorRoute,
      accountAppearanceRoute,
      accountNotificationsRoute,
      accountPasskeysRoute,
      accountLinkedIdentitiesRoute,
      accountSignedInDevicesRoute,
    ]),
    homeRoute,
    nowRoute,
    workRoute.addChildren([
      boardRoute,
      ideasRoute,
      initiativesRoute,
      experimentsRoute,
      roadmapsRoute,
      pullRequestsRoute,
      ciRunsRoute,
      daysRoute,
      archivedRoute,
    ]),
    initiativeRoute,
    experimentRoute.addChildren([experimentTryRoute]),
    roadmapRoute,
    taskRoute,
    peopleRoute,
    personRoute.addChildren([
      personOverviewRoute,
      personWorkRoute,
      conversationsRoute,
      memoryRoute,
      roleCardRoute,
      roleCardEditRoute,
    ]),
    hireFromScratchRoute,
    authorityRoute,
    serversRoute.addChildren([serversHomeRoute, newServerRoute, serverRoute]),
    projectsRoute.addChildren([
      projectsHomeRoute,
      projectRoute.addChildren([
        projectOverviewRoute,
        projectFilesRoute,
        projectCommandsRoute,
        projectEnvironmentRoute,
        projectPipelinesRoute,
        projectPipelineRoute,
        projectIssuesRoute,
        projectCiRoute,
        projectRunEnvironmentRoute,
        projectDevicesRoute,
        projectTestTargetsRoute,
        projectActionsRoute,
        projectActionRoute,
        projectRoutinesRoute,
        projectRoutineRoute,
        projectInstalledAppsRoute,
        projectInstalledAppRoute.addChildren([
          installedAppOverviewRoute,
          installedAppLogsRoute,
          installedAppRecordRoute,
          installedAppCommandsRoute,
          installedAppNotesRoute,
          installedAppPermissionsRoute,
          installedAppServerSetupRoute,
        ]),
        projectEngineRoute,
        projectSkillsRoute,
        projectServerValuesRoute,
        projectProjectSpaceRoute,
        projectFeaturesRoute,
        projectAppearanceRoute,
      ]),
    ]),
    toolShelfRoute,
    removedToolsRoute,
    openToolRoute.addChildren([
      toolTabRoute,
      toolVersionsRoute,
      toolRecordRoute.addChildren([toolRecordEntryRoute]),
      toolAccessRoute,
      toolDataRoute,
    ]),
    filesSpacesRoute.addChildren([
      filesSpacesHomeRoute,
      filesSpaceRoute.addChildren([
        filesSpaceRootFolderRoute,
        filesSpaceFolderRoute,
        filesSpaceFileRoute,
        filesSpaceBinRoute,
        filesSpaceHistoryRoute,
      ]),
    ]),
    statsRoute,
    systemHealthRoute,
    liveViewRoute,
    activityRoute,
    settingsRoute.addChildren([
      settingsHomeRoute,
      settingsPipelinesRoute,
      settingsPipelineRoute,
      settingsStageTemplatesRoute,
      settingsStageTemplateRoute,
      settingsDutiesRoute,
      settingsSkillsRoute,
      settingsMcpServersRoute,
      settingsEnginesRoute,
      settingsFilesSpacesRoute,
      settingsNewFilesSpaceRoute,
      settingsToolShelfRoute,
      settingsFilesSpaceRoute,
      settingsServersRoute,
      settingsNewServerRoute,
      settingsServerRoute,
      settingsOfficeIdentityRoute,
      settingsOfficeLimitsRoute,
      settingsOfficeInstructionsRoute,
      settingsPromptTemplatesRoute,
      settingsDropReasonsRoute,
      settingsUsersRoute,
      settingsSigningInRoute,
      settingsTelemetryRoute,
      settingsUpdatesRoute,
      settingsAppearanceRoute,
      settingsNotificationsRoute,
    ]),
  ]),
});

/** The app's router; a test makes one on the same route tree with a memory history. */
export type OfficeRouter = typeof router;
