# Files of `apps/service/src/modules/github`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `github.module.ts`: GitHubModule
- `index.fixtures.ts`: FAKE_GITHUB_SECRETS, FAKE_ISSUES_CONTROL_PATH, FAKE_PERMISSIONS_CONTROL_PATH, FAKE_PULL_REQUESTS_CONTROL_PATH, FAKE_RUNS_CONTROL_PATH, FAKE_WORKFLOWS_CONTROL_PATH, FAKE_TOKEN_PREFIXES, FakeGitHub, FakeGitHubApp, RecordedRequest, FAKE_DEFAULT_PERMISSIONS, FakeAccountType, FakePermissionLevel, FakeRepository, FakeCheckRun, FakeChecks, FakeCommitStatus, FakeMerge, FakePullRequest, FakeRepositorySettings, PullRequestControl, FakeWorkflowRun, FakeWorkflowRunChanges, RunControl, FakeJob, FakeJobStep, JobLogRequest, FakeIssue, FakeIssueChanges, FakeIssueClose, FakeIssueComment, IssueControl, FakeDispatch, FakeRef, FakeTag, FakeWorkflow, WorkflowControl, registeredGitHubAppForTests, signedInWithGitHubForTests

## adapters/github/

- `fake-github-installations.fixtures.ts`: FakeRepository, FakePermissionLevel, FakeAccountType, FAKE_DEFAULT_PERMISSIONS, ApiAnswer, FakeInstallations
- `fake-github-issues.fixtures.ts`: FakeIssue, FakeIssueChanges, FakeIssueComment, FakeIssueClose, issueControlSchema, IssueControl, FakeIssues
- `fake-github-jobs.fixtures.ts`: FakeJobStep, FakeJob, JobLogRequest, FakeJobs, FakeJobLogHost
- `fake-github-pulls.fixtures.ts`: FakePullRequest, FakeRepositorySettings, FakeMerge, FakeCheckRun, FakeCommitStatus, FakeChecks, pullRequestControlSchema, PullRequestControl, FakePullRequests
- `fake-github-repository-contents.fixtures.ts`: FakeRelease, FakeCommit, FAKE_DOWNLOAD_TOKEN, FakeRepositoryContents
- `fake-github-runs.fixtures.ts`: FakeWorkflowRun, FakeWorkflowRunChanges, runControlSchema, RunControl, FakeWorkflowRuns, workflowIdOf, shaOf
- `fake-github-workflows.fixtures.ts`: FakeWorkflow, FakeTag, FakeRef, FakeDispatch, workflowControlSchema, WorkflowControl, FakeWorkflows, pageOf
- `fake-github.fixtures.ts`: FAKE_GITHUB_SECRETS, FAKE_TOKEN_PREFIXES, FakeGitHubApp, RecordedRequest, FAKE_INSTALLATIONS_CONTROL_PATH, FAKE_PULL_REQUESTS_CONTROL_PATH, FAKE_PERMISSIONS_CONTROL_PATH, FAKE_RUNS_CONTROL_PATH, FAKE_WORKFLOWS_CONTROL_PATH, FAKE_ISSUES_CONTROL_PATH, FAKE_USER_TOKENS_CONTROL_PATH, FakeGitHub
- `github-job-log.ts`: JobLogLimits, JOB_LOG_GONE, downloadedJobLog, endOfLog
- `github-repository-rest-api.ts`: GitHubRepositoryRestApi
- `github-requests.ts`: REST_HEADERS, CallFor, GitHubRequests, repositoryPathOf, refusalMessageOf
- `github-rest-api.ts`: GitHubRestApi
- `serve-fake-github.fixtures.ts`
- Tests: github-job-log.test.ts, github-rest-api.test.ts

## adapters/http/

- `github-app.controller.ts`: GitHubAppController
- `github-office-actions.controller.ts`: GitHubOfficeActionsController
- `github-return-urls.ts`: RETURN_PATHS, officeOriginOf, returnUrlsOf
- `github-state-response.ts`: githubStateResponse
- `github.controller.ts`: GitHubController
- Tests: github-app.controller.full.test.ts, github-app.controller.test.ts, github.controller.full.test.ts, github.controller.test.ts

## adapters/office-actions/

- `github-office-actions.ts`: GitHubOfficeActions
- Tests: github-office-actions.test.ts

## adapters/postgres/

- `github.schema.ts`: githubApp, githubSignIn
- `postgres-github-app.ts`: PostgresGitHubApp
- `postgres-github-sign-in.ts`: PostgresGitHubSignIn
- Tests: postgres-github-app.test.ts, postgres-github-sign-in.test.ts

## adapters/websocket/

- `github-web-events.ts`: GitHubWebEvents

## application/

- `app-registration.ts`: ManifestForm, AppRegistration
- `github-access.ts`: SignedInAccess, GitHubAccess, failedAccess
- `github-identities.ts`: IdentityAuthorization, IdentityReturn, GitHubIdentities
- `github-issues.ts`: IssueOnGitHub, IssueStateOnGitHub, FoundIssueOnGitHub, OpenIssuesOnGitHub, GitHubIssues, IssueCloseReason
- `github-permissions.ts`: LackedPermissions, GitHubPermissions
- `github-pull-requests.ts`: PullRequestOnRemote, OpenedPullRequestOnGitHub, OpenPullRequestOnGitHub, PullRequestStatusOnGitHub, CiRunOnGitHub, ManualWorkflowOnGitHub, RefsOfRepositoryOnGitHub, WorkflowStartOnGitHub, RunsStartedByHandOnGitHub, MergeMethodsOnGitHub, MergeOnGitHub, MergedOnGitHub, GitHubPullRequests
- `github-repository-reads.ts`: GitHubRepositoryReads
- `github-sign-in.ts`: SignInState, SignInReturn, GitHubSignIn, refusalReason
- `github-urls.ts`: GitHubUrls, GITHUB_URLS, appInstallUrl, gitHubUrl
- `pending-states.ts`: PendingStates
- `sign-in-changes.ts`: SignInChanges
- Tests: github-access.full.test.ts, github-access.test.ts, github-failed-runs.test.ts, github-identities.test.ts, github-issues.test.ts, github-permissions.test.ts, github-pull-requests.full.test.ts, github-pull-requests.test.ts, github-repository-reads.test.ts

## domain/

- `ci-run-status.ts`: GitHubCiRunStatus, ciRunStatusOf
- `github-app.ts`: GitHubApp, GitHubAppManifest, PermissionLevel, REQUIRED_PERMISSIONS, MissingPermission, missingPermissions, ManifestReturnUrls, gitHubAppManifest, GitHubAppRegistrationFailed
- `github-events.ts`: GitHubAppRegistered, GitHubSignedIn, GitHubPermissionsChecked, GitHubSignedOut
- `github-identity.ts`: GitHubIdentity, GitHubIdentityFailed
- `github-repository.ts`: GitHubRepository, GitHubAccessFailed, NotSignedInWithGitHub
- `merge-refusal.ts`: GITHUB_MERGE_METHODS, GitHubMergeMethod, MergeSettingsOnGitHub, allowedMergeMethodsOf, RefusalOnGitHub, PullRequestNotChanged, PullRequestChangedOnGitHub, GITHUB_UNREACHABLE, mergeRefusal, closeRefusal
- `pull-request-status.ts`: GitHubPullRequestState, GitHubChecks, GitHubMergeable, CheckRunOnGitHub, CommitStatusOnGitHub, ChecksOnGitHub, checksOf, mergeableOf, pullRequestStateOf
- `pull-request.ts`: RepositoryOnGitHub, PullRequestToOpen, PullRequestNotOpened, repositoryOnGitHubOf, fullNameOf, pullRequestRefusal
- `repository-not-read.ts`: RepositoryNotReadWhy, RepositoryNotRead
- `sign-in.ts`: UserTokens, needsRefresh, usableRefreshToken, SignedOutReason, KeptSignIn, GitHubSignInFailed
- `workflow-dispatch.ts`: DispatchInputType, DispatchInput, dispatchInputsOf
- Tests: ci-run-status.full.test.ts, ci-run-status.test.ts, pull-request-status.full.test.ts, pull-request-status.test.ts, pull-request.full.test.ts, workflow-dispatch.full.test.ts, workflow-dispatch.test.ts

## ports/

- `github-api.ts`: SignInCode, GitHubUser, TokenAnswer, GitHubApi, IssueListing, IssueCloseReason, IssueOnGitHubApi, DispatchableWorkflowOnGitHub, RefsOnGitHub, WorkflowDispatch, WorkflowRunOnGitHub, FailedJobOnGitHub, WorkflowRunsQuery, PullRequestMerge, MergeAnswer, PullRequestOnGitHub, ListedPullRequest, PullRequestDetail, GitHubInstallation, PullRequestAnswer, GitHubApiFailure, GitHubUnreachable
- `github-app-repository.fixtures.ts`: GitHubAppForTests, registeredGitHubAppForTests
- `github-app-repository.ts`: GitHubAppRepository
- `github-repository-api.ts`: RequestsLeft, PageOnGitHub, ReleaseInRepository, TagInRepository, CommitInRepository, PullRequestInRepository, IssueInRepository, CiRunInRepository, EntryInRepository, FileInRepository, ListedState, GitHubReadRefused, GitHubRepositoryApi
- `github-sign-in-repository.fixtures.ts`: GitHubSignInForTests, signedInWithGitHubForTests
- `github-sign-in-repository.ts`: GitHubSignInRepository
