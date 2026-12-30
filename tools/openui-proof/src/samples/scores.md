| Engine and model | Format | Answers | With a drawn part | Broken | Fitting | Answer tokens, mean | Thinking tokens, mean | Instructions, tokens | Fence characters | The same parts as our block | Fence streams, mean s | Nothing drawn meanwhile, mean s |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| claude-code, claude-haiku-5-5 | openui | 10 | 9 | 0 | 10 | 217 | 574 | 1371 | 2812 | 2933 | 0.51 | 0.24 |
| claude-code, claude-haiku-5-5 | own | 10 | 9 | 0 | 10 | 212 | 370 | 577 | 2790 | 2781 | 0.47 | 0.47 |
| claude-code, claude-sonnet-5-5 | openui | 3 | 3 | 0 | 3 | 308 | 171 | 1365 | 1539 | 1661 | 1.29 | 0.38 |
| claude-code, claude-sonnet-5-5 | own | 3 | 3 | 0 | 3 | 351 | 91 | 574 | 1266 | 1262 | 0.72 | 0.72 |
| copilot-cli, auto | openui | 10 | 5 | 0 | 6 | 126 | 84 | 886 | 2110 | 2146 | 0.54 | 0.09 |
| copilot-cli, auto | own | 10 | 9 | 0 | 10 | 126 | 78 | 536 | 2842 | 2832 | 0.21 | 0.21 |

| Engine and model | Format | Question | Drawn | Fitting | Broken | Numbers not in the records |
| --- | --- | --- | --- | --- | --- | --- |
| claude-code, claude-haiku-5-5 | openui | week | stat-cards, chart | yes |  | 20 |
| claude-code, claude-haiku-5-5 | openui | tokens-by-project | chart | yes |  |  |
| claude-code, claude-haiku-5-5 | openui | engines | comparison | yes |  |  |
| claude-code, claude-haiku-5-5 | openui | waiting | task-list | yes |  |  |
| claude-code, claude-haiku-5-5 | openui | usage-window | chart | yes |  |  |
| claude-code, claude-haiku-5-5 | openui | task-time | chart | yes |  |  |
| claude-code, claude-haiku-5-5 | openui | months | comparison | yes |  | 21, 3, 25, 6.3, 8, 13, 30, 1.5 |
| claude-code, claude-haiku-5-5 | openui | failing-stage | chart | yes |  | 9.3, 26.8, 3.6, 2.8 |
| claude-code, claude-haiku-5-5 | openui | in-progress | task-list | yes |  |  |
| claude-code, claude-haiku-5-5 | openui | words-only | words | yes |  |  |
| claude-code, claude-haiku-5-5 | own | week | chart | yes |  |  |
| claude-code, claude-haiku-5-5 | own | tokens-by-project | chart | yes |  |  |
| claude-code, claude-haiku-5-5 | own | engines | comparison | yes |  |  |
| claude-code, claude-haiku-5-5 | own | waiting | task-list | yes |  |  |
| claude-code, claude-haiku-5-5 | own | usage-window | chart | yes |  |  |
| claude-code, claude-haiku-5-5 | own | task-time | chart | yes |  |  |
| claude-code, claude-haiku-5-5 | own | months | comparison | yes |  | 20.7, 3, 25.0, 6.3, 7.5, 13, 29.5, 1.5, 24.6 |
| claude-code, claude-haiku-5-5 | own | failing-stage | chart | yes |  | 9.3, 26.8, 3.6, 2.8 |
| claude-code, claude-haiku-5-5 | own | in-progress | task-list | yes |  |  |
| claude-code, claude-haiku-5-5 | own | words-only | words | yes |  |  |
| claude-code, claude-sonnet-5-5 | openui | week | stat-cards, chart, comparison | yes |  | 20, 47 |
| claude-code, claude-sonnet-5-5 | openui | engines | comparison, chart | yes |  |  |
| claude-code, claude-sonnet-5-5 | openui | waiting | task-list | yes |  |  |
| claude-code, claude-sonnet-5-5 | own | week | stat-cards, chart | yes |  | 20 |
| claude-code, claude-sonnet-5-5 | own | engines | comparison | yes |  |  |
| claude-code, claude-sonnet-5-5 | own | waiting | task-list | yes |  |  |
| copilot-cli, mai-code-2-flash | openui | week | stat-cards, chart | yes |  | 20, 1.6 |
| copilot-cli, mai-code-2-flash | openui | tokens-by-project | words | no |  |  |
| copilot-cli, mai-code-2-flash | openui | engines | stat-cards, comparison | yes |  | 13 |
| copilot-cli, mai-code-2-flash | openui | waiting | words | no |  |  |
| copilot-cli, mai-code-2-flash | openui | usage-window | words | no |  |  |
| copilot-cli, gpt-6-luna | openui | task-time | chart, stat-cards | yes |  | 176, 73, 27 |
| copilot-cli, mai-code-2-flash | openui | months | comparison | yes |  | 20.7, 25, 7.5, 29.5, 24.6 |
| copilot-cli, mai-code-2-flash | openui | failing-stage | words | no |  |  |
| copilot-cli, mai-code-2-flash | openui | in-progress | task-list | yes |  | 50, 33, 20 |
| copilot-cli, mai-code-2-flash | openui | words-only | words | yes |  |  |
| copilot-cli, mai-code-2-flash | own | week | stat-cards, chart | yes |  | 20, 1.6 |
| copilot-cli, mai-code-2-flash | own | tokens-by-project | chart | yes |  |  |
| copilot-cli, mai-code-2-flash | own | engines | comparison | yes |  |  |
| copilot-cli, gpt-6-luna | own | waiting | task-list | yes |  |  |
| copilot-cli, mai-code-2-flash | own | usage-window | chart | yes |  |  |
| copilot-cli, gpt-6-luna | own | task-time | chart | yes |  |  |
| copilot-cli, mai-code-2-flash | own | months | comparison | yes |  | 3, 6.3, 13, 1.5 |
| copilot-cli, gpt-6-luna | own | failing-stage | chart | yes |  |  |
| copilot-cli, mai-code-2-flash | own | in-progress | task-list | yes |  | 50, 33, 20 |
| copilot-cli, mai-code-2-flash | own | words-only | words | yes |  |  |
