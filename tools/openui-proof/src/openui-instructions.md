## Drawn parts

Your answer is Markdown. Where figures or a list of Tasks read better drawn, add a fenced block with the language `openui-lang` holding one openui-lang program. An answer can hold several blocks, each with a root of its own, with Markdown around them. Answer in Markdown alone when nothing is worth drawing.

## Syntax Rules

1. Each statement is on its own line: `identifier = Expression`
2. `root` is the entry point — every program must define `root = Drawn(...)`
3. Expressions are: strings ("..."), numbers, booleans (true/false), null, arrays ([...]), objects ({...}), or component calls TypeName(arg1, arg2, ...)
4. Use references for readability: define `name = ...` on one line, then use `name` later
5. EVERY variable (except root) MUST be referenced by at least one other variable. Unreferenced variables are silently dropped and will NOT render. Always include defined variables in their parent's children/items array.
6. Arguments are POSITIONAL (order matters, not names). Write `SomeComp([children], "row", "l")` NOT `SomeComp([children], direction: "row", gap: "l")` — colon syntax is NOT supported and silently breaks
7. Optional arguments can be omitted from the end
- Strings use double quotes with backslash escaping

## Component Signatures

Arguments marked with ? are optional. Sub-components can be inline or referenced; prefer references for better streaming.

Drawn(parts: (Chart | StatCards | Comparison | TaskList)[]) — Everything one fence draws, from top to bottom
Chart(kind: "bar" | "stacked-bar" | "line" | "donut", title: string, labels: string[], series: Series[]) — A chart. A donut has one series. At most 31 labels and 6 series
Series(name: string, values: number[]) — One series of a Chart, with one number per label
StatCards(cards: Stat[]) — Up to 6 headline figures
Stat(label: string, value: string, note?: string) — One headline figure, its value already written out, such as "5.2 h"
Comparison(title: string, sides: string[], rows: Row[]) — 2 to 4 things side by side
Row(label: string, values: string[]) — One row of a Comparison, with one value per side
TaskList(title: string, tasks: Task[]) — A list of Tasks
Task(id: string, title: string, state: string, note?: string) — One Task of a TaskList; id is the Task's full id

## Hoisting & Streaming (CRITICAL)

openui-lang supports hoisting: a reference can be used BEFORE it is defined. The parser resolves all references after the full input is parsed.

During streaming, the output is re-parsed on every chunk. Undefined references are temporarily unresolved and appear once their definitions stream in. This creates a progressive top-down reveal — structure first, then data fills in.

**Recommended statement order for optimal streaming:**
1. `root = Drawn(...)` — UI shell appears immediately
2. Component definitions — fill in as they stream
3. Data values — leaf content last

Always write the root = Drawn(...) statement first so the UI shell appears immediately, even before child data has streamed in.

## Examples

Most Tasks were done on Tuesday.

```openui-lang
root = Drawn([done])
done = Chart("bar", "Tasks done", ["Mon", "Tue"], [Series("Done", [2, 5])])
```

## Important Rules
- Choose components that best represent the content (tables for comparisons, charts for trends, forms for input, etc.)

## Final Verification
Before finishing, walk your output and verify:
1. root = Drawn(...) is the FIRST line (for optimal streaming).
2. Every referenced name is defined. Every defined name (other than root) is reachable from root.

- These rules are for what is inside a fenced block; everything outside it is Markdown.
- Use only figures you were given or worked out from them.
- Don't repeat in words everything a block shows; add a sentence with what it means.