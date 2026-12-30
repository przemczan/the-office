# OpenUI proof

Can our engines write [OpenUI](https://openui.com) well enough to draw charts and cards in a chat answer, and is it better than a fenced block of our own? Measured on 2026-12-30 with `tools/openui-proof`.

## Recommendation: our own block

- **The engines write OpenUI well enough.** All 17 answers that used it drew, with no error.
- **They write our own block just as well.** All 13 answers that used it drew, with no error.
- **OpenUI costs more for the same drawing.** It adds 512 to 794 more tokens of instructions to a session, 35 kB (gzip) to the web bundle, and a package that sends telemetry when it is installed.
- **OpenUI has two points in its favour.** A part fills in while it streams, where our block waits behind "Drawing…". And Copilot CLI drew 5 answers of 10 with it, against 1 with our block.
- **What would change this:** answers that hold large or nested layouts, forms or live data, which OpenUI is made for and a JSON block isn't.

**The user chose our own block on 2026-12-30.** The weakest point, Copilot CLI, was then asked again with [firmer instructions](#copilot-cli-asked-again): it drew 9 answers of 10, where it had drawn 1.

## What was asked

- **Ten questions** with made-up records, such as "How did this week's Tasks go?". Nine are worth drawing; one is best answered in words.
- **Four parts**, each drawn with components of `packages/ui`: a chart, stat cards, a comparison and a list of Tasks.
- **Two formats**, both inside a Markdown answer: an `openui-lang` fence, and a `drawn` fence holding JSON checked with zod. Ours covers all four parts, wider than the chart alone the Task named, so both formats are held to the same parts and the same limits.
- **One fresh session per question**, with no tools and the instructions added to the engine's own system prompt.
- **49 model calls:** 20 per engine type on the cheap model, 6 on the chats' default model, and 3 without instructions to measure what the instructions cost.

| Engine type | Model | Questions per format |
| --- | --- | --: |
| Claude Code | `claude-haiku-5-5` | 10 |
| Claude Code | `claude-sonnet-5-5`, the chats' default | 3 |
| Copilot CLI | Auto, which ran `mai-code-2-flash`, and `gpt-6-luna` once per format | 10 |

**Not measured:** Codex and Gemini, which have no sign-in where this ran, and OpenAI-compatible APIs. Copilot's model can't be chosen on this account ([engine check](../engine-check.md#runs)).

## Results

| | Format | Answers with a drawn part | Of those, broken | Answers that fit the question | Instructions, tokens | Answer, mean tokens |
| --- | --- | --: | --: | --: | --: | --: |
| Claude Code, Haiku | OpenUI | 9 of 10 | 0 | 10 of 10 | 1,371 | 217 |
| | Our block | 9 of 10 | 0 | 10 of 10 | 577 | 212 |
| Claude Code, Sonnet | OpenUI | 3 of 3 | 0 | 3 of 3 | 1,365 | 308 |
| | Our block | 3 of 3 | 0 | 3 of 3 | 574 | 351 |
| Copilot CLI, Auto | OpenUI | 5 of 10 | 0 | 6 of 10 | 886 | 126 |
| | Our block | 1 of 10 | 0 | 2 of 10 | 374 | 76 |

- "Fits" means it drew a part that suits the question, or drew nothing for the question best answered in words.
- Answer tokens leave out thinking. Haiku thought more with OpenUI (574 tokens a question against 370), which one run can't separate from chance.
- **The formats are the same length.** The parts OpenUI drew take 6,461 characters in its language and 6,740 as our JSON.
- Every answer's row is in [scores.md](../../tools/openui-proof/src/samples/scores.md), where Copilot CLI's with our block are those of the second run, below.

### Copilot CLI asked again

The instructions for our block now say when an answer must be drawn, and that a list, a table or a run of figures in a sentence doesn't stand in for it. The same ten questions were asked once more, ten model calls, on the same day:

| Copilot CLI, Auto, our block | Answers with a drawn part | Of those, broken | Answers that fit the question | Instructions, tokens | Answer, mean tokens |
| --- | --: | --: | --: | --: | --: |
| First wording | 1 of 10 | 0 | 2 of 10 | 374 | 76 |
| Firmer wording | 9 of 10 | 0 | 10 of 10 | 536 | 126 |

- **The wording was most likely the cause, not the format.** It is still one run of ten, and Auto chose `gpt-6-luna` for 3 of the questions, where it had chosen it for 1.
- **One drawing misleads.** Asked to compare two months, it headed a column "November" and filled it with the differences, such as "+12" Tasks done. The block is well formed, so no check can catch it.
- "Stage 3 of 6" is again shown as "50% complete".
- **Claude Code wasn't asked again**, so its answers are to the first wording.
- The answers replace the first run's in the samples.
- **Chats give the instructions another way**, so expect fewer drawings there. Here every session had them from its start; a chat is told in a line not to draw by default, and reads them with a tool once it decides to ([spec §2.4.4](../spec/2.4.4-messages.md#answering-with-drawn-parts)). How often people then draw wasn't measured.

### What goes wrong

- **Nothing was malformed**, in either format. The counts are small, though: a format that fails one time in ten would still come through 13 answers clean one time in four, and 17 answers one time in six.
- **Copilot CLI often doesn't draw** and answers in words or a Markdown table.
- **Drawn figures were right.** Those not in the records were checked by hand: all are correctly worked out, such as failure rates. Copilot did show "Stage 3 of 6" as "50%", which reads more into it than the records say. The words of the answers had slips in both formats, such as a day named as the worst that wasn't.
- **Words repeat the drawing.** Haiku listed the Tasks in words and drew them too, in both formats, though told not to.
- **A comparison loses its column names at chat width.** `DataTable` hides its headers below 640px, so nothing says which side is which. This is our component's doing, in both formats, and has to be solved before a comparison is used.
- **Long values overflow a narrow stat card**, such as "48 Tasks" in three cards side by side.

### While it streams

- **OpenUI** fills in: cards appear one by one, then the chart, series by series. On average, the first part showed 0.24 s into a block that took 0.51 s on Haiku, and 0.38 s into 1.29 s on Sonnet.
- **Our block** shows "Drawing…" until it closes: 0.47 s on Haiku, 0.72 s on Sonnet. It holds one part where an OpenUI block can hold several, so its times are for the first part alone.
- **A half-written value shows as if it were whole:** "Last week: 6" for a moment before "6.8 h". The points of a chart not written yet stand at zero, which is how our views fill it in. The page also jumps as parts are added.
- Copilot CLI delivers its text in bursts, so streaming matters little there.

## The package

`@openuidev/react-lang` 1.4.3, with `lang-core` 1.4.3, `devtools` 0.3.2 and `observability` 0.0.4, all MIT, and `lucide-react` 0.575.0, ISC. 1.4.3 was the newest version on 2026-12-30.

- **Works with ours:** React 19.3.1 and zod 4.6.7, type-checked, tested and drawn in Chromium from a production build. It holds no `eval`.
- **Bundle:** +104.4 kB, +35.0 kB gzip, on a page that already has React, zod, Markdown and the four parts. Our block adds 0.3 kB.
- **Inside Markdown:** yes. The answer is split at its fences, and each `openui-lang` fence gets its own `Renderer`.
- **Its own inline mode can't be used.** Those instructions are written for editing a dashboard and tell the model to answer a question "with text only — NO code". Ours leave the mode off and say where the fence goes.

### What it sends

- **Installing `lang-core` sends telemetry** to PostHog: a salted hash of the repository's address, a random install id, the versions of OpenUI, Node and npm, the operating system, and whether it runs in CI or Docker. As a normal dependency it would do so on every `npm ci`, CI included, unless install scripts are off or `OPENUI_TELEMETRY_DISABLED=1` or `DO_NOT_TRACK=1` is set. It never ran here: the package was installed apart, with scripts off.
- **In development mode it loads its devtools from cdn.jsdelivr.net**, at whatever 0.x version is newest. The production bundle holds neither that nor the telemetry, and its page made no request outside itself.
- Telemetry while running is off unless `OPENUI_RUNTIME_TELEMETRY_ENABLED` is set.

### Data calls, actions and links

Each was kept off twice, in the instructions and in the drawing, and tested there:

- **Data calls:** the instructions leave out `Query` and `Mutation`, and the `Renderer` gets no `toolProvider`, so one written anyway reaches nothing.
- **Actions:** none of our components triggers one, and the `Renderer` gets no `onAction`. An unknown component, such as a button, isn't drawn.
- **Links:** text in a part is only ever text. A Task links by its id, which must be a UUID.

Our own block has none of these to keep off.

## Where it is

- [packages/contracts/src/drawn-parts.ts](../../packages/contracts/src/drawn-parts.ts): the format of our own block. The chat draws it.
- `tools/openui-proof/`: the questions and the runner. The instructions for our block are in `packages/contracts/src/drawn-parts-instructions.ts`, as people are given them.
- `tools/openui-proof/src/samples/`: the recorded answers in our block and with no instructions, with each piece's time and the tokens. `scores.md` there has the scores of both formats.
- [README.md](../../tools/openui-proof/README.md): how to run it. `npm run ask` makes real model calls.

The OpenUI package, the drawing and the answers in its language were removed once our own block was chosen. They are in git history.
