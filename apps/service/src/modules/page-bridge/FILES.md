# Files of `apps/service/src/modules/page-bridge`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `page-bridge.fixtures.ts`: ANN, BEN, THREAD_ID, OTHER_THREAD_ID, SESSION_ID, ROLE_KEY, FakeLink, FakeThreads, FakeAuthority, FakeOperateAuthority, FakeSignedInRequests, pageBridgeTestbed, PageBridgeTestbed, failureOf
- `page-bridge.module.ts`: PageBridgeModuleOptions, PageBridgeModule

## adapters/conversations/

- `conversations-threads.ts`: ConversationsThreads
- `shared-tab-thread-lines.ts`: SharedTabThreadLines

## adapters/http/

- `shared-tabs.controller.ts`: PageBridgeRefusalsFilter, SharedTabsController, sharedTabResponse

## adapters/office-tools/

- `page-bridge-office-tools.ts`: PageBridgeOfficeTools

## adapters/people/

- `people-read-the-page-authority.ts`: PeopleReadThePageAuthority, PeopleOperateThePageAuthority

## adapters/web-events/

- `shared-tab-web-events.ts`: SharedTabWebEvents

## adapters/websocket/

- `contract-page-answers.ts`: ContractPageAnswers
- `page-bridge-route.ts`: PageBridgeRoute
- `page-bridge-socket-link.ts`: PageBridgeSocket, PageBridgeSocketLink

## application/

- `page-operations.ts`: PageOperations
- `page-reads.ts`: PageReads
- `pending-page-requests.ts`: PendingPageRequests
- `shared-tab-calls.ts`: PAGE_REQUEST_TIMEOUT_MS, SharedTabCalls
- `shared-tabs.ts`: SharedTabs
- Tests: page-operations.test.ts, page-reads.test.ts, pending-page-requests.test.ts, shared-tabs.test.ts

## domain/

- `page-bridge-refused.ts`: PageBridgeRefused, SharedTabNotFound
- `page-content.ts`: PAGE_RESULT_MAX_CHARACTERS, PAGE_CONTENT_NOTICE, asPageContent, cappedResultText
- `shared-tab-events.ts`: SharedTabStarted, SharedTabEnded
- `shared-tab.ts`: SharedTabAccess, SHARED_TAB_RECONNECT_MS, SharedThread, SharedTabState, SharedTabEndedWhy, SharedTab, sharedLine, endedLine, endedReason
- Tests: page-content.test.ts

## ports/

- `page-answers.ts`: PageAnswers
- `page-bridge-link.ts`: PageRequest, PageMessage, PageBridgeLink
- `threads.ts`: ShareableThread, Threads, ReadThePageAuthority, OperateThePageAuthority
