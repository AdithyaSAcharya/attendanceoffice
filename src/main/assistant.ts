import { z } from "zod";
import {
  REVIEW_FILTERS,
  REVIEW_LABELS,
  type AssistResult,
  type MonthReview,
  type ReminderIssue,
  type ReviewFilter,
} from "../shared/monthReview";

const MODEL = "qwen3.5:2b-q4_K_M";
const ENDPOINT = "http://127.0.0.1:11434";
const tags = z.object({
  models: z.array(z.object({ name: z.string(), size: z.number() })),
});
const answer = z.object({
  message: z.object({ content: z.string().max(6000) }),
});
const wording = z.object({ text: z.string().min(1).max(280) });
const recordFilter = z.object({ filter: z.enum(REVIEW_FILTERS).nullable() });

async function askLocal<T extends z.ZodType>(
  schema: T,
  instruction: string,
  input: string,
  session: AbortSignal,
): Promise<z.infer<T> | undefined> {
  const signal = AbortSignal.any([session, AbortSignal.timeout(15000)]);
  try {
    const installed = await fetch(ENDPOINT + "/api/tags", {
      signal,
      redirect: "error",
    });
    if (!installed.ok) return;
    const { models } = tags.parse(await installed.json());
    if (!models.some((model) => model.name === MODEL && model.size > 0)) return;

    const response = await fetch(ENDPOINT + "/api/chat", {
      method: "POST",
      redirect: "error",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        think: false,
        keep_alive: "1m",
        options: { temperature: 0, num_ctx: 2048, num_predict: 160 },
        format: z.toJSONSchema(schema),
        messages: [
          { role: "system", content: instruction },
          { role: "user", content: input },
        ],
      }),
    });
    if (!response.ok) return;
    const { message } = answer.parse(await response.json());
    return schema.parse(JSON.parse(message.content));
  } catch {
    return;
  }
}

export async function draftReminder(
  employeeName: string,
  day: string,
  issue: ReminderIssue,
  signal: AbortSignal,
): Promise<AssistResult<string>> {
  const event = issue === "checkOut" ? "check-out" : "lunch return";
  const date = new Date(day + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const fallback =
    issue === "checkOut"
      ? "Could you confirm what time you left?"
      : "Could you confirm what time you returned from lunch?";
  const generated = await askLocal(
    wording,
    "Rewrite the quoted question in a brief, courteous tone. Ask what time the event happened. The previous sentence already includes the employee and the date. Write only the question, without dates, placeholders, extra requests, or consequences. Return the JSON object.",
    fallback,
    signal,
  );
  const question = generated?.text.trim();
  const usable =
    !!question &&
    question.length <= 130 &&
    !/[\d\r\n\[\]{}<>]/.test(question) &&
    /\b(?:what time|when)\b/i.test(question) &&
    question.endsWith("?") &&
    (issue === "checkOut"
      ? /check.?out|finish|leave|left/i
      : /lunch|break|return/i
    ).test(question);
  return {
    value:
      "Hi " +
      employeeName +
      ", Clockdesk shows a missing " +
      event +
      " for " +
      date +
      ". " +
      (usable ? question : fallback),
    source: usable ? "local-ai" : "built-in",
  };
}

export async function summarizeMonth(
  review: MonthReview,
  signal: AbortSignal,
): Promise<AssistResult<string>> {
  const counts = review.counts;
  const facts =
    [
      counts.checkOut + " missing check-outs",
      counts.breakReturn + " overdue lunch returns",
      counts.excessBreak +
        (counts.excessBreak === 1 ? " shift" : " shifts") +
        " over the break allowance",
      counts.late + " late arrivals",
      counts.absent + " absence days",
      counts.leave + " approved leave days",
    ].join("; ") + ".";
  const priorities = [
    ...(counts.breakReturn ? ["check overdue lunch returns"] : []),
    ...(counts.checkOut ? ["verify missing check-outs"] : []),
    ...(counts.excessBreak
      ? ["review break durations over the allowance"]
      : []),
    ...(counts.absent ? ["verify recorded absences"] : []),
    ...(counts.late ? ["review recorded late arrivals"] : []),
  ];
  if (!priorities.length)
    return {
      value: facts + " No attendance follow-up flagged.",
      source: "built-in",
    };
  const answer = await askLocal(
    wording,
    "Write one short handover sentence ordering only the supplied review actions. Do not add names, numbers, causes, or policy advice. Keep actions about verifying attendance records.",
    priorities.join("; "),
    signal,
  );
  const advice = answer?.text.trim();
  const usable = !!advice && !/[\d\r\n]/.test(advice);
  return {
    value:
      facts +
      "\n" +
      (usable ? advice : "Follow up: " + priorities.join("; ") + "."),
    source: usable ? "local-ai" : "built-in",
  };
}

const KEYWORDS: [RegExp, ReviewFilter][] = [
  [
    /overdue.*(?:lunch|break)|(?:lunch|break).*(?:miss|return|open)/i,
    "breakReturn",
  ],
  [/check.?out|forgot.*(?:leave|leav)|clock.?out/i, "checkOut"],
  [
    /(?:long|excess|over).*(?:lunch|break)|(?:lunch|break).*allowance/i,
    "excessBreak",
  ],
  [/\bearly\b/i, "early"],
  [/\bundertime\b|shortfall/i, "undertime"],
  [/\blate(?:ness)?\b/i, "late"],
  [/\babsen(?:t|ce)|no.?show/i, "absent"],
  [/\bleave\b|\bvacation\b/i, "leave"],
  [/attention|exceptions|unresolved/i, "attention"],
  [/all.*(?:attendance|days|records)/i, "all"],
];

export async function findRecords(
  question: string,
  signal: AbortSignal,
): Promise<AssistResult<ReviewFilter | null>> {
  if (
    /\b(?:today|yesterday|tomorrow|(?:this|last|next) (?:week|month))\b|\b\d{4}-\d{2}/i.test(
      question,
    )
  )
    return { value: null, source: "built-in" };
  const supported = REVIEW_FILTERS.map(
    (key) => key + ": " + REVIEW_LABELS[key],
  );
  const generated = await askLocal(
    recordFilter,
    "Choose the matching attendance filter, or null for an unsupported or ambiguous question. Scope is already limited to the selected month and department. Do not select a filter for a specific person's name or a different date range. Available filters: " +
      supported.join("; "),
    question,
    signal,
  );
  if (generated) return { value: generated.filter, source: "local-ai" };
  return {
    value: KEYWORDS.find(([pattern]) => pattern.test(question))?.[1] ?? null,
    source: "built-in",
  };
}
