# Files of `apps/service/src/modules/mcp-servers`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `mcp-server-office-actions.module.ts`: McpServerOfficeActionsModule
- `mcp-servers.fixtures.ts`: startMcpServersApplication
- `mcp-servers.module.ts`: McpServersModule

## adapters/http/

- `mcp-server-office-actions.controller.ts`: McpServerOfficeActionsController
- `mcp-server-refusals.filter.ts`: McpServerRefusalsFilter
- `mcp-server-responses.ts`: toMcpServerResponse, toReviewResponse, toToolResponse, toNewMcpServerMessage, withConnection, toServerValueResponse
- `mcp-servers.controller.fixtures.ts`: SECRET, aName, aServer, serverOf, reasonsOf, aFakeServer, PROCESS_TIMEOUT
- `mcp-servers.controller.ts`: McpServersController
- Tests: mcp-servers.controller.full.test.ts, mcp-servers.controller.test.ts

## adapters/office-actions/

- `mcp-server-office-actions.fixtures.ts`: toolOf, sender
- `mcp-server-office-actions.ts`: McpServerOfficeActions
- Tests: mcp-server-office-actions.full.test.ts, mcp-server-office-actions.test.ts

## adapters/postgres/

- `mcp-servers.schema.ts`: mcpServers, roleMcpServers, projectServerValues, sessionMcpServers
- `postgres-mcp-server-repository.ts`: PostgresMcpServerRepository
- `postgres-project-server-value-repository.ts`: PostgresProjectServerValueRepository
- `postgres-role-mcp-server-repository.ts`: PostgresRoleMcpServerRepository
- `postgres-session-mcp-server-repository.ts`: PostgresSessionMcpServerRepository

## adapters/websocket/

- `mcp-server-web-events.ts`: McpServerWebEvents

## application/

- `mcp-server-launch.ts`: officeWideValues, launchOf
- `mcp-server-library.ts`: McpServerReview, McpServerLibrary
- `project-server-values.ts`: ProjectServerValueView, ProjectMcpServerValues, ProjectServerValues
- `role-mcp-servers.ts`: McpServerOnCard, RoleMcpServers
- `session-mcp-servers.ts`: PreparedMcpServer, PreparedMcpServers, SessionMcpServerRequest, SessionMcpServers
- Tests: mcp-tools-test-project-check.test.ts, session-mcp-servers.full.test.ts, session-mcp-servers.test.ts

## domain/

- `mcp-server-changes.ts`: McpServerChange, addMcpServer, changeMcpServer, turnOnMcpServer, turnOffMcpServer, removeMcpServer
- `mcp-server-events.ts`: McpServerAdded, McpServerChanged, McpServerTurnedOn, McpServerTurnedOff, McpServerRolesChanged, McpServerRemoved
- `mcp-server-not-found.ts`: McpServerNotFound
- `mcp-server-refused.ts`: McpServerRefused
- `mcp-server-review.ts`: reviewDigest
- `mcp-server.fixtures.ts`: anMcpServer
- `mcp-server.ts`: MCP_SERVER_TRANSPORTS, McpServerTransport, McpServerConnection, ServerValue, MCP_SERVER_STATES, McpServerState, McpServerTool, McpServer, ServerValueEdit, McpServerEdit, NewMcpServer, NAME_LENGTH, SESSION_TOOL_NAME_LENGTH, sessionToolName, toolsTooLongForSessions, mcpServerNameProblems, mcpServerNameTaken, connectionProblems, serverValueProblems, trimmedConnection, withoutSecrets, sameConnection
- `pasted-config.ts`: pastedMcpServer
- `project-server-values.ts`: ProjectServerValue, ProjectServerValueEdit, editedProjectServerValues, projectServerValuesAfterChange, serverValuesFor, missingRequiredValues, keptValue
- `session-mcp-servers.ts`: RecordedMcpServer, SessionMcpServerRecord, LeftOutMcpServer, startProblem, sessionTools, recordedMcpServer, resumeProblem
- Tests: mcp-server-changes.full.test.ts, pasted-config.full.test.ts, project-server-values.full.test.ts, session-mcp-servers.full.test.ts

## ports/

- `mcp-server-repository.ts`: McpServerUpdate, McpServerRepository
- `project-server-value-repository.ts`: ProjectServerValueRepository
- `role-mcp-server-repository.ts`: RoleMcpServer, RoleMcpServerRepository
- `session-mcp-server-repository.ts`: SessionMcpServerRepository
