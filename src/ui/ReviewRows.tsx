import { useState } from "react";
import { ATTENDANCE_LABELS, Person, pretty } from "./Attendance";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import {
  REVIEW_FILTERS,
  REVIEW_LABELS,
  type MonthReview,
  type ReminderIssue,
  type ReviewFilter,
  type ReviewRow,
} from "../shared/monthReview";

const PAGE_SIZE = 20;

export function ReviewRows({
  review,
  filter,
  setFilter,
  busy,
  onCorrect,
  onBreak,
  onDraft,
}: {
  review: MonthReview;
  filter: ReviewFilter;
  setFilter: (value: ReviewFilter) => void;
  busy: boolean;
  onCorrect: (row: ReviewRow) => void;
  onBreak: (row: ReviewRow) => void;
  onDraft: (row: ReviewRow, issue: ReminderIssue) => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const query = search.trim().toLowerCase();
  const matches = review.rows
    .filter(
      (row) =>
        row.flags.includes(filter) &&
        [row.name, row.id, row.department]
          .join(" ")
          .toLowerCase()
          .includes(query),
    )
    .sort(
      (a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name),
    );
  const lastPage = Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1);
  const current = Math.min(page, lastPage);
  const start = current * PAGE_SIZE;
  const visible = matches.slice(start, start + PAGE_SIZE);

  return (
    <Card>
      <header className="mb-4 justify-between">
        <label className="min-w-48">
          Show records
          <NativeSelect
            aria-label="Show records"
            value={filter}
            onChange={(event) => {
              const next = REVIEW_FILTERS.find(
                (value) => value === event.target.value,
              );
              if (next) setFilter(next);
            }}
          >
            {REVIEW_FILTERS.map((value) => (
              <option key={value} value={value}>
                {REVIEW_LABELS[value]} ({review.counts[value]})
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="min-w-48">
          Find an employee
          <Input
            type="search"
            value={search}
            placeholder="Name, ID or department"
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
          />
        </label>
      </header>
      {!visible.length ? (
        <p className="py-3">No records match this selection.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full" aria-label="Month-end records">
            <thead>
              <tr>
                {[
                  "Employee",
                  "Date",
                  "Check in",
                  "Check out",
                  "Review",
                  "Actions",
                ].map((column) => (
                  <th scope="col" key={column}>
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const canCorrect = row.flags.includes("checkOut");
                const canReviewBreak =
                  row.flags.includes("breakReturn") ||
                  row.flags.includes("excessBreak");
                const issue = row.flags.includes("breakReturn")
                  ? "Lunch return overdue"
                  : canCorrect
                    ? "Check-out missing"
                    : "";
                const reminder = row.flags.includes("breakReturn")
                  ? "breakReturn"
                  : canCorrect
                    ? "checkOut"
                    : undefined;
                return (
                  <tr key={row.id + row.date} data-date={row.date}>
                    <td>
                      <Person x={row} />
                    </td>
                    <td>{pretty(row.date)}</td>
                    <td>
                      {row.arrival || "—"}
                      {row.inDate && row.inDate !== row.date && (
                        <p>{pretty(row.inDate)}</p>
                      )}
                    </td>
                    <td>
                      {row.departure || "—"}
                      {row.outDate && row.outDate !== row.date && (
                        <p>{pretty(row.outDate)}</p>
                      )}
                    </td>
                    <td>
                      <span className={"pill " + row.status}>
                        {issue ||
                          (row.leaveType
                            ? row.leaveType + " leave"
                            : (ATTENDANCE_LABELS[row.status] ?? row.status))}
                      </span>
                      {row.flags
                        .filter(
                          (value) =>
                            value !== "all" &&
                            value !== "attention" &&
                            value !== "leave" &&
                            value !== "absent",
                        )
                        .map((value) => (
                          <p key={value} className="mt-1 text-xs">
                            {REVIEW_LABELS[value]}
                          </p>
                        ))}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {canCorrect && (
                          <Button
                            variant="ghost"
                            className="h-8 px-2 text-xs"
                            disabled={busy}
                            onClick={() => onCorrect(row)}
                          >
                            Edit attendance
                          </Button>
                        )}
                        {canReviewBreak && (
                          <Button
                            variant="ghost"
                            className="h-8 px-2 text-xs"
                            disabled={busy}
                            onClick={() => onBreak(row)}
                          >
                            Review breaks
                          </Button>
                        )}
                        {reminder && (
                          <Button
                            variant="outline"
                            className="h-8 px-2 text-xs"
                            disabled={busy}
                            onClick={() => onDraft(row, reminder)}
                          >
                            Draft reminder
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {matches.length > PAGE_SIZE && (
        <footer className="mt-3 flex items-center justify-between gap-3">
          <p className="text-xs">
            {start + 1}–{start + visible.length} of {matches.length} records
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={!current}
              onClick={() => setPage(current - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              disabled={current === lastPage}
              onClick={() => setPage(current + 1)}
            >
              Next
            </Button>
          </div>
        </footer>
      )}
    </Card>
  );
}
