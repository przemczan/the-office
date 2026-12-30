# OpenUI proof

What [docs/design/openui-proof.md](../../docs/design/openui-proof.md) measured. Everything runs from the repository's root.

It holds the ten questions, the recorded answers and the runner that asks. The block's format and its [instructions](../../packages/contracts/src/drawn-parts-instructions.ts) are in [packages/contracts](../../packages/contracts/src/drawn-parts.ts), and the chat draws it. The tool is not part of the product.

`npm test --workspace @the-office/openui-proof` tests the recorded answers, with no model calls. It reads the built `packages/contracts`, so run `npm run build --workspace @the-office/contracts` first. Asking the engines is done by hand.

OpenUI's package, its drawing and its recorded answers were removed once our own block was chosen. They are in git history. `src/samples/scores.md` still holds the scores of both formats.

## Asking the engines

Real model calls, which cost quota. An answer replaces the one recorded for the same question, engine, model and format in `src/samples/`; the others stay.

```sh
npm run ask --workspace @the-office/openui-proof -- --engine claude-code --format own --questions week
```

- `--engine`: `claude-code` (needs `ENGINE_CHECK_CLAUDE_CODE_OAUTH_TOKEN`) or `copilot-cli` (needs `COPILOT_GITHUB_TOKEN`).
- `--format`: `own`, or `none` for no instructions.
- `--model`: Claude Code's model, `claude-haiku-5-5` unless given.
- `--questions`: ids from `src/questions.ts`, all ten unless given.
