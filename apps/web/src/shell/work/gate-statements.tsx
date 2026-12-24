import type { ReactNode } from "react";
import type { StatementsAtTheCheck } from "./gate-card-words.ts";

/**
 * At the Gate that is the Definition of Done check (spec §2.3), the statements still to meet, which
 * Continue publishes over, and apart from them the user's own, an Out of reach one with its Agent's
 * latest why.
 */
export function GateStatements({ unmet, yours }: StatementsAtTheCheck): ReactNode {
  return (
    <>
      {unmet.length > 0 && (
        <section className="gate-statements" aria-label="Definition of Done not reported met">
          <p className="gate-statements-title gate-statements-unmet">Not reported met</p>
          <ul className="gate-statements-list">
            {unmet.map((statement, index) => (
              <li key={index}>{statement}</li>
            ))}
          </ul>
        </section>
      )}
      {yours.length > 0 && (
        <section className="gate-statements" aria-label="Definition of Done yours to check">
          <p className="gate-statements-title">Yours to check once it is done</p>
          <ul className="gate-statements-list">
            {yours.map(({ statement, outOfReachWhy }, index) => (
              <li key={index}>
                {statement}
                {outOfReachWhy !== undefined && (
                  <span className="gate-statements-why">Out of reach: {outOfReachWhy}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
