import { useEffect, useState } from "react";
import { CalendarCheck } from "lucide-react";
import {
  dateKey,
  LEAVE_KINDS,
  type LeavePreview,
  type LeaveRange,
} from "../shared/domain";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import type { Employee, EmployeeData } from "./employeeData";

export type LoadLeavePreview = (range: LeaveRange) => Promise<LeavePreview>;

function workingDays(days: number) {
  return days + (days === 1 ? " working day" : " working days");
}

export function LeaveApproval({
  employee,
  year,
  revision,
  busy,
  loadPreview,
  onExpired,
  onApprove,
}: {
  employee: Employee;
  year: string;
  revision: EmployeeData;
  busy: boolean;
  loadPreview: LoadLeavePreview;
  onExpired: () => void;
  onApprove: (request: LeaveRange & { reason: string }) => Promise<boolean>;
}) {
  const today = dateKey();
  const first = year + "-01-01";
  const last = year + "-12-31";
  const earliest = employee.joined > first ? employee.joined : first;
  const defaultDate = today.startsWith(year) ? today : earliest;
  const [day, setDay] = useState(defaultDate);
  const [until, setUntil] = useState(defaultDate);
  const [kind, setKind] = useState<LeaveRange["kind"]>("Annual");
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<{
    key: string;
    revision: EmployeeData;
    preview?: LeavePreview;
    error?: string;
  }>();
  const validRange = day >= earliest && until >= day && until <= last;
  const key = validRange ? [employee.id, day, until, kind].join("/") : "";
  const current =
    result?.key === key && result.revision === revision ? result : undefined;
  const preview = current?.preview;
  const insufficient = !!preview?.charge && preview.remaining < 0;

  useEffect(() => {
    if (!key) return;
    let ignore = false;
    const timer = setTimeout(() => {
      loadPreview({ id: employee.id, day, until, kind }).then(
        (preview) => {
          if (!ignore) setResult({ key, revision, preview });
        },
        (error: unknown) => {
          if (ignore) return;
          const message =
            error instanceof Error
              ? error.message
              : "Couldn't check these dates.";
          if (message === "Sign in again") onExpired();
          else setResult({ key, revision, error: message });
        },
      );
    }, 180);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [day, employee.id, key, kind, loadPreview, onExpired, revision, until]);

  return (
    <Card>
      <h2>Approve leave</h2>
      <p className="mb-4">
        Booking for <strong className="text-current">{employee.name}</strong> ·{" "}
        {employee.id}
      </p>
      <form
        className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!preview || insufficient || !reason.trim()) return;
          if (
            await onApprove({
              id: employee.id,
              day,
              until,
              kind,
              reason: reason.trim(),
            })
          )
            setReason("");
        }}
      >
        <label>
          First day
          <Input
            type="date"
            name="day"
            min={earliest}
            max={last}
            value={day}
            required
            onChange={(event) => {
              const next = event.target.value;
              if (until === day || until < next) setUntil(next);
              setDay(next);
            }}
          />
        </label>
        <label>
          Last day
          <Input
            type="date"
            name="until"
            min={day || earliest}
            max={last}
            value={until}
            onChange={(event) => setUntil(event.target.value)}
            required
          />
        </label>
        <label>
          Leave type
          <NativeSelect
            name="kind"
            value={kind}
            className="w-full max-w-none"
            onChange={(event) => {
              const next = LEAVE_KINDS.find(
                (value) => value === event.target.value,
              );
              if (next) setKind(next);
            }}
          >
            {LEAVE_KINDS.map((value) => (
              <option key={value} value={value}>
                {value}
                {value === "Unpaid" ? "" : " · paid"}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label>
          Reason
          <Input
            name="reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Brief reason"
            required
            maxLength={80}
          />
        </label>
        <div
          aria-live="polite"
          className="sm:col-span-2 rounded-lg border bg-slate-50 dark:bg-slate-950 p-4"
        >
          {current?.error ? (
            <p role="alert" className="text-red-700 dark:text-red-300">
              {current.error}
            </p>
          ) : preview ? (
            <>
              <strong>
                {workingDays(preview.dates.length)} · {preview.charge} paid{" "}
                {preview.charge === 1 ? "day" : "days"} used
              </strong>
              {insufficient ? (
                <p role="alert" className="mt-1 text-red-700 dark:text-red-300">
                  {Math.abs(preview.remaining)} more paid{" "}
                  {preview.remaining === -1 ? "day needed" : "days needed"}.
                  Adjust the allowance, dates or leave type.
                </p>
              ) : (
                <p className="mt-1">
                  {preview.remaining} paid days remaining after approval.
                </p>
              )}
              {preview.skipped > 0 && (
                <p className="mt-1">
                  {preview.skipped} holiday or weekly off{" "}
                  {preview.skipped === 1 ? "day skipped" : "days skipped"}.
                </p>
              )}
            </>
          ) : (
            <p>
              {key
                ? "Checking working days and balance…"
                : "Choose a valid date range in this year."}
            </p>
          )}
        </div>
        <Button
          className="sm:col-span-2 justify-self-start"
          disabled={busy || !preview || insufficient || !reason.trim()}
        >
          <CalendarCheck size={16} aria-hidden="true" /> Approve leave
        </Button>
      </form>
    </Card>
  );
}
