# Files of `apps/service/src/modules/prompt-templates`

Written whole by `npm run maps` from the code; never edit it. What the folder is for is in [MAP.md](MAP.md).

## ./

- `index.domain.ts`: promptTemplate, PromptTemplate, PromptValues, PromptTexts, flagField, renderedPart
- `index.fixtures.ts`: promptTemplatesFor, PromptTemplateRepository, PromptTemplateRepositoryForTests
- `prompt-templates.module.ts`: PromptTemplatesModule

## adapters/http/

- `prompt-template-refusals.filter.ts`: PromptTemplateRefusalsFilter
- `prompt-templates.controller.ts`: PromptTemplatesController
- Tests: prompt-templates.controller.test.ts

## adapters/postgres/

- `postgres-prompt-template-repository.ts`: PostgresPromptTemplateRepository
- `prompt-templates.schema.ts`: promptTemplateVersions
- Tests: postgres-prompt-template-repository.test.ts

## adapters/websocket/

- `prompt-template-web-events.ts`: PromptTemplateWebEvents

## application/

- `prompt-template-catalog.ts`: PromptTemplateCatalog
- `prompt-templates.ts`: PromptTemplates
- Tests: prompt-templates.test.ts

## domain/

- `prompt-template-events.ts`: PromptTemplateChanged
- `prompt-template-not-found.ts`: PromptTemplateNotFound
- `prompt-template-refused.ts`: PromptTemplateRefused, refusalOf
- `prompt-template-state.ts`: PromptTemplateState, promptTemplateState
- `prompt-template-version.ts`: PromptTemplateChange, PromptTemplateVersion, versionAfter
- `prompt-template.fixtures.ts`: A_TEMPLATE
- `prompt-template.ts`: PromptTemplateDomain, PromptVariable, PromptVariables, PromptValues, PromptTemplate, promptTemplate
- `prompt-text-problems.ts`: PROMPT_TEXT_MAX_CHARACTERS, PromptTextProblem, promptTextProblems
- `prompt-texts.ts`: PromptTexts, defaultPromptTexts
- `render-prompt.ts`: renderPrompt
- `rendered-part.ts`: renderedPart, flagField
- `user.ts`: UserRef
- Tests: prompt-text-problems.test.ts, prompt-texts.test.ts

## ports/

- `prompt-template-repository.fixtures.ts`: PromptTemplateRepositoryForTests
- `prompt-template-repository.ts`: PromptTemplateRepository
