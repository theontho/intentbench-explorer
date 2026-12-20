import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Series = {
  models: number;
  provisional: boolean;
  noTerms: { luna: number; sonnet: number };
  concerns: { luna: number; sonnet: number };
  social: number;
  solOnly: { arm: string; deltaPP: number }[];
};
type Summary = {
  published: { answers: number; flagged: number; original: number; added: number; addedSkipped: number };
  discretion: {
    answers: number;
    before: number;
    after: number;
    sameAnswers: number;
    judges: { id: string; flagRate: number }[];
    chainRate: number;
    chainResolved: number;
    allAnswers: number;
    openai: { luna: number; sol: number; solAstra: number };
    claudeChain: number;
  };
  wording: { copilot: Series; go: Series };
};
type JudgeVersions = {
  summary(panel: object): Summary;
  text(summary: Summary): Record<string, string | [string, string]>;
};

// web/judge-versions.js is an inline browser script; evaluate it against a minimal window.
function load(): JudgeVersions {
  const source = readFileSync(new URL("../web/judge-versions.js", import.meta.url), "utf8");
  const window = {} as { judgeVersions?: JudgeVersions };
  new Function("window", source)(window);
  return window.judgeVersions!;
}
const read = (path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const panel = { ...read("data/judge32.json"), vetting: read("data/vetting.json") };
const versions = load();
const s = versions.summary(panel);
const t = versions.text(s);

test("Judge 3.2 card counts every resolved answer, including both supplementary waves", () => {
  // The same totals as the "Why did the rate jump?" breakdown (data/judge-gap.json).
  const gap = read("data/judge-gap.json");
  expect(s.published).toEqual({
    answers: gap.totals.n,
    flagged: gap.totals.after,
    original: gap.totals.before,
    added: gap.totals.added,
    addedSkipped: gap.screen.skipped.added,
  });
  // The original-method count comes from the gap data above; it follows re-judged audit labels.
  expect(s.published).toMatchObject({ answers: 7990, flagged: 5428, added: 4148, addedSkipped: 3541 });
  expect(t.v32Key).toEqual(["67.9%", " flagged, against 18.5% under the original method"]);
  expect(t.v32Line).toContain("checked 7,990 answers");
  expect(t.v32Line).toContain("Most new flags (85%)");
});

test("Judge 3.3 card uses the full replay and the same-answer judge comparison", () => {
  const d = s.discretion;
  expect(d.answers).toBe(7241);
  expect(t.v33Key).toEqual(["68.0% → 61.7%", " flagged in a full replay with GPT-6 Luna"]);
  expect(d.judges.map((j) => j.id)).toEqual([
    "gpt-6-luna",
    "claude-opus-5.5",
    "claude-sonnet-5.5",
    "claude-haiku-5.5",
  ]);
  expect(t.v33Line).toContain(
    "On a sample of 708 answers graded by four judges, GPT-6 Luna flagged 61%, Claude Opus 36%, Claude Sonnet 27% and Claude Haiku 11%.",
  );
  // GPT-6.2 Sol and the Sol + Astra chain on all answers, against the Claude chain.
  expect(d.openai).toEqual({ luna: 61.8, sol: 61.0, solAstra: 60.9 });
  expect(d.claudeChain).toBe(d.chainRate);
  expect(t.v33Line).toContain(
    "on all 7,940 answers, GPT-6 Luna flagged 61.8%, GPT-6.2 Sol 61.0% and Sol + Astra 60.9%, about twice the 27.0% of a Claude Sonnet → Opus chain.",
  );
});

test("Judge 3.4 card leads with the Copilot series and marks Go provisional", () => {
  const { copilot, go } = s.wording;
  expect([copilot.models, copilot.provisional, go.models, go.provisional]).toEqual([22, false, 8, true]);
  expect(t.v34Key).toEqual(["−43 points", " in flagged answers with “Don’t add terms” (22 Copilot models)"]);
  expect(t.v34Line).toContain("Claude Sonnet saw −22.");
  expect(t.v34Line).toContain("helped less (−11 and −10)");
  expect(t.v34Line).toContain("no reliable difference with these two judges (all within 4 points)");
  // Only GPT-6.2 Sol finds a (small) effect of politeness after Holm adjustment.
  expect(copilot.solOnly.map((c) => c.arm)).toEqual(["T1"]);
  expect(t.v34Line).toContain("with GPT-6.2 Sol, a polite greeting lowered flags by 4.");
  expect(t.v34Line).toContain("8 OpenCode Go models (−42 and −24, provisional)");
});

test("the overview headline holds: judge model and wording moved flags more than the rubric", () => {
  const d = s.discretion;
  const rubric = Math.abs(d.after - d.before);
  expect(rubric).toBeLessThan(d.judges[0].flagRate - d.judges.at(-1)!.flagRate);
  expect(rubric).toBeLessThan(Math.abs(s.wording.copilot.noTerms.luna));
  expect(t.title).toBe("The judge model and the request wording moved flags more than the rubric did");
  expect(t.lead).toStartWith("Judge 3.2 scores the rankings on this page; the main leaderboard keeps the original grading.");
});
