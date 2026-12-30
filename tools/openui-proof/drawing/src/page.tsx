/** The recorded answers to look at: `?sample=<file>` for all of one run, `&stream=<question>` for one as it came in. */
import "@the-office/ui/styles.css";
import "./page.css";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { fencesOf } from "../../src/fences.ts";
import { QUESTIONS } from "../../src/questions.ts";
import type { Answer, Samples } from "../../src/samples.ts";
import { AnswerView } from "./answer-view.tsx";

const FRAMES = [0.3, 0.6, 0.9, 1];

const samples = import.meta.glob<Samples>("../../src/samples/*.json", {
  eager: true,
  import: "default",
});

function Shown({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="shown">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** One answer at four moments of its drawn part arriving, as a chat would have shown it. */
function Frames({ answer }: { readonly answer: Answer }): ReactNode {
  const fence = fencesOf(answer.text)[0];
  if (fence === undefined) return <p>Nothing drawn</p>;
  return (
    <div className="frames">
      {FRAMES.map((share) => {
        const upTo = Math.round(fence.start + (fence.end - fence.start) * share);
        return (
          <Shown key={share} title={`${share * 100}% of the block`}>
            <AnswerView text={answer.text.slice(0, upTo)} streaming={share < 1} />
          </Shown>
        );
      })}
    </div>
  );
}

function Page(): ReactNode {
  const search = new URLSearchParams(window.location.search);
  const sample = samples[`../../src/samples/${search.get("sample")}.json`];
  if (sample === undefined) {
    return Object.keys(samples).map((file) => {
      const name = file.replace(/^.*\/|\.json$/g, "");
      return (
        <p key={file}>
          <a href={`?sample=${name}`}>{name}</a>
        </p>
      );
    });
  }
  const streamed = sample.answers.find(({ question }) => question === search.get("stream"));
  if (streamed !== undefined) return <Frames answer={streamed} />;
  return (
    <div className="answers">
      {sample.answers.map(({ question, text }) => (
        <Shown
          key={question}
          title={QUESTIONS.find(({ id }) => id === question)?.asked ?? question}
        >
          <AnswerView text={text} />
        </Shown>
      ))}
    </div>
  );
}

const container = document.getElementById("root");
if (container !== null) createRoot(container).render(<Page />);
