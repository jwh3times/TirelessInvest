import type { FormEvent, ReactNode } from "react";
import { Brand } from "./Brand";
import { ThemeButton } from "./ThemeButton";

/** What the product does, beside the form: the design's three points under the headline. */
const POINTS = [
  "Decisions use closing prices; trades fill at the next day's open.",
  "Every result is measured against SPY under the same costs.",
  "Simulated money only. Past performance does not predict future results.",
];

/** Two lines, the strategy against SPY's dashed amber, behind the side panel's text. */
function SideChart() {
  return (
    <svg className="auth-chart" viewBox="0 0 600 260" preserveAspectRatio="none"
      aria-hidden="true" focusable="false">
      <path d="M0 220 C60 210 90 180 130 190 S210 150 250 160 S330 110 370 125 S450 80 500 90 S570 50 600 40"
        fill="none" stroke="var(--acc)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      <path d="M0 230 C50 200 80 150 120 200 S190 110 240 180 S300 60 350 150 S430 30 480 120 S560 20 600 60"
        fill="none" stroke="var(--bm)" strokeWidth="2" strokeDasharray="6 5"
        vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** The signed-out pages' frame: the side panel saying what the product does, and the form beside
 *  it with the theme button. Below 960px the two stack, the panel on top (styles.css). */
export function AuthShell({ onSubmit, children }: {
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}) {
  return (
    <div className="auth">
      <section className="auth-side">
        <div className="auth-brand"><Brand size={30} /></div>
        <SideChart />
        <div className="auth-pitch">
          <h1>Can a strategy beat just holding the index?</h1>
          <ul>
            {POINTS.map((p) => (
              <li key={p}><span aria-hidden="true">→</span>{p}</li>
            ))}
          </ul>
        </div>
      </section>
      <main className="auth-main">
        <ThemeButton />
        <form className="auth-form" onSubmit={onSubmit}>
          {children}
        </form>
      </main>
    </div>
  );
}

/** A form's error, in the design's alert box. */
export function AuthError({ message }: { message: string | null }) {
  return message ? <div role="alert" className="auth-error">{message}</div> : null;
}
