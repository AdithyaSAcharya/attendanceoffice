import { useEffect, useRef, useState, type FormEvent } from "react";
import { Search, Sparkles } from "lucide-react";
import type { MonthScope } from "../shared/domain";
import {
  REVIEW_LABELS,
  type AssistResult,
  type ReviewFilter,
} from "../shared/monthReview";
import { Button, Card, Input } from "./components/ui";

export type MonthAssistant = {
  summarize: (scope: MonthScope) => Promise<AssistResult<string>>;
  find: (question: string) => Promise<AssistResult<ReviewFilter | null>>;
};

export function ReviewAssistant({
  scope,
  actions,
  onFilter,
  onExpired,
}: {
  scope: MonthScope;
  actions: MonthAssistant;
  onFilter: (filter: ReviewFilter) => void;
  onExpired: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState<"summary" | "search" | null>(null);
  const [summary, setSummary] = useState<AssistResult<string>>();
  const [feedback, setFeedback] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function showError(error: unknown) {
    if (!mounted.current) return;
    const message =
      error instanceof Error ? error.message : "Couldn't complete the request.";
    if (message === "Sign in again") onExpired();
    else setFeedback(message);
  }

  async function summarize() {
    setPending("summary");
    setFeedback("");
    try {
      const result = await actions.summarize(scope);
      if (mounted.current) setSummary(result);
    } catch (error) {
      showError(error);
    } finally {
      if (mounted.current) setPending(null);
    }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim()) return;
    setPending("search");
    setFeedback("");
    try {
      const result = await actions.find(question.trim());
      if (!mounted.current) return;
      if (result.value) {
        onFilter(result.value);
        setFeedback(
          "Showing " +
            REVIEW_LABELS[result.value].toLowerCase() +
            " for the selected month and department.",
        );
      } else {
        setFeedback(
          "Choose the month and department above, then ask about late arrivals, missing check-outs, lunch returns, or approved leave.",
        );
      }
    } catch (error) {
      showError(error);
    } finally {
      if (mounted.current) setPending(null);
    }
  }

  return (
    <Card className="space-y-4">
      <header className="items-center justify-between">
        <h2 className="mb-0 flex items-center gap-2">
          <Sparkles size={18} aria-hidden="true" /> Attendance assistant
        </h2>
        <Button
          variant="outline"
          disabled={!!pending}
          onClick={() => void summarize()}
        >
          {pending === "summary"
            ? "Preparing summary…"
            : "Summarize for handover"}
        </Button>
      </header>
      <form className="flex items-end gap-3" onSubmit={search}>
        <label className="grow min-w-48">
          Find records in this review
          <Input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            maxLength={180}
            placeholder="Who missed check-out?"
          />
        </label>
        <Button variant="outline" disabled={!!pending || !question.trim()}>
          <Search size={16} aria-hidden="true" />{" "}
          {pending === "search" ? "Finding records…" : "Find records"}
        </Button>
      </form>
      <p aria-live="polite">{feedback}</p>
      {summary && (
        <div
          className="rounded-lg border bg-slate-50 p-4 dark:bg-slate-950"
          aria-live="polite"
        >
          <strong>Handover summary</strong>
          <p className="mt-2 whitespace-pre-line">{summary.value}</p>
          <p className="mt-2 text-xs">
            {summary.source === "local-ai"
              ? "Clockdesk totals with local AI wording"
              : "Summary from Clockdesk records"}
          </p>
        </div>
      )}
    </Card>
  );
}
