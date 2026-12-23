import { useEffect, useState } from "react";
import { FileSpreadsheet, Download } from "lucide-react";
import { dateKey, type MonthScope } from "../shared/domain";
import type {
  MonthReview,
  ReminderIssue,
  ReviewFilter,
  ReviewRow,
} from "../shared/monthReview";
import { TimeBalanceStats } from "./TimeBalanceStats";
import { duration } from "./Attendance";
import { ReviewAssistant, type MonthAssistant } from "./ReviewAssistant";
import { ReviewRows } from "./ReviewRows";
import { Button, Card, Input, NativeSelect } from "./components/ui";

export type LoadMonthReview = (scope: MonthScope) => Promise<MonthReview>;

export function MonthEndReview({
  departments,
  revision,
  busy,
  loadReview,
  assistant,
  onExpired,
  onExport,
  onCorrect,
  onBreak,
  onDraft,
}: {
  departments: { name: string }[];
  revision: object;
  busy: boolean;
  loadReview: LoadMonthReview;
  assistant: MonthAssistant;
  onExpired: () => void;
  onExport: (format: "xlsx" | "csv", scope: MonthScope) => void;
  onCorrect: (row: ReviewRow) => void;
  onBreak: (row: ReviewRow) => void;
  onDraft: (row: ReviewRow, issue: ReminderIssue) => void;
}) {
  const currentMonth = dateKey().slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [department, setDepartment] = useState("");
  const [filter, setFilter] = useState<ReviewFilter>("attention");
  const [attempt, setAttempt] = useState(0);
  const key = month + "/" + department;
  const [result, setResult] = useState<{
    key: string;
    revision: object;
    attempt: number;
    review?: MonthReview;
    error?: string;
  }>();
  const current =
    result?.key === key &&
    result.revision === revision &&
    result.attempt === attempt
      ? result
      : undefined;
  const review = current?.review;
  const scope = { month, department: department || undefined };

  useEffect(() => {
    let ignore = false;
    loadReview({ month, department: department || undefined }).then(
      (review) => {
        if (!ignore) setResult({ key, revision, attempt, review });
      },
      (error: unknown) => {
        if (ignore) return;
        const message =
          error instanceof Error ? error.message : "Couldn't load this review.";
        if (message === "Sign in again") onExpired();
        else setResult({ key, revision, attempt, error: message });
      },
    );
    return () => {
      ignore = true;
    };
  }, [month, department, key, revision, attempt, loadReview, onExpired]);

  return (
    <div className="space-y-5">
      <Card>
        <header className="justify-between">
          <div className="flex flex-wrap gap-3">
            <label>
              Review month
              <Input
                type="month"
                max={currentMonth}
                value={month}
                onChange={(event) => {
                  const next = event.target.value;
                  if (/^20\d{2}-\d{2}$/.test(next) && next <= currentMonth)
                    setMonth(next);
                }}
              />
            </label>
            <label>
              Department
              <NativeSelect
                aria-label="Review department"
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
              >
                <option value="">All departments</option>
                {departments.map(({ name }) => (
                  <option key={name}>{name}</option>
                ))}
              </NativeSelect>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy || !review?.rows.length}
              onClick={() => onExport("csv", scope)}
            >
              <Download size={16} aria-hidden="true" /> Export CSV
            </Button>
            <Button
              disabled={busy || !review?.rows.length}
              onClick={() => onExport("xlsx", scope)}
            >
              <FileSpreadsheet size={16} aria-hidden="true" /> Export Excel
            </Button>
          </div>
        </header>
      </Card>
      {review ? (
        <>
          <div className="attendance-metrics">
            {[
              ["Needs attention", review.counts.attention],
              ["Employees in scope", review.employees],
              ["Days attended", review.attended],
              ["Overtime", duration(review.overtime)],
            ].map(([label, value]) => (
              <Card key={label} className="p-4">
                <p className="text-xs">{label}</p>
                <strong className="stat-value">{value}</strong>
              </Card>
            ))}
          </div>
          <div
            className="rounded-lg border px-4 py-3 bg-slate-50 dark:bg-slate-900"
            role="status"
          >
            {review.counts.attention
              ? review.counts.checkOut +
                " missing check-outs · " +
                review.counts.breakReturn +
                " overdue lunch returns. Review these before handover."
              : "No missed check-outs or overdue lunch returns for this selection."}
            {month === currentMonth && (
              <p className="text-xs mt-1">
                The current month is still in progress.
              </p>
            )}
          </div>
          <TimeBalanceStats rows={review.rows} />
          <ReviewAssistant
            key={key}
            scope={scope}
            actions={assistant}
            onFilter={setFilter}
            onExpired={onExpired}
          />
          <ReviewRows
            key={key + "/" + filter}
            {...{
              review,
              filter,
              setFilter,
              busy,
              onCorrect,
              onBreak,
              onDraft,
            }}
          />
        </>
      ) : (
        <Card>
          {current?.error ? (
            <div className="flex items-center justify-between gap-3">
              <p role="alert">{current.error}</p>
              <Button variant="outline" onClick={() => setAttempt(attempt + 1)}>
                Retry
              </Button>
            </div>
          ) : (
            <p role="status">Loading month-end review…</p>
          )}
        </Card>
      )}
    </div>
  );
}
