# OpenUI proof

What [docs/design/openui-proof.md](../../docs/design/openui-proof.md) measured. Everything runs from the repository's root.

`npm test --workspace @the-office/openui-proof` tests our own block and the recorded answers, with no model calls and no OpenUI. The rest is run by hand.

## Asking the engines

Real model calls, which cost quota. An answer replaces the one recorded for the same question, engine, model and format in `src/samples/`; the others stay.

```sh
npm run ask --workspace @the-office/openui-proof -- --engine claude-code --format openui --questions week
```

- `--engine`: `claude-code` (needs `ENGINE_CHECK_CLAUDE_CODE_OAUTH_TOKEN`) or `copilot-cli` (needs `COPILOT_GITHUB_TOKEN`).
- `--format`: `own`, `openui`, or `none` for no instructions.
- `--model`: Claude Code's model, `claude-haiku-5-5` unless given.
- `--questions`: ids from `src/questions.ts`, all ten unless given.

## Drawing the answers

OpenUI is installed apart, with its install scripts off, as one of them sends telemetry:

```sh
npm ci --ignore-scripts --prefix tools/openui-proof/drawing
npx tsc -p tools/openui-proof/drawing
npx vitest run --root tools/openui-proof/drawing
NODE_ENV=production node tools/openui-proof/drawing/measure-bundle.ts
NODE_ENV=production node tools/openui-proof/drawing/shoot.ts .office/screenshots
```

`vitest run -u` writes `src/openui-instructions.md` and `src/samples/scores.md` again after a change to the library or the samples.
