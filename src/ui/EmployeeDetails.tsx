import { useEffect, useState } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { dateKey } from "../shared/domain";
import { Person, pretty } from "./Attendance";
import { EmployeeAttendance } from "./EmployeeAttendance";
import { PersonalDetails, type PersonalAPI } from "./PersonalDetails";
import { LeaveHistory } from "./LeaveHistory";
import { VirtualIds } from "./VirtualIds";
import type { VirtualIdAPI } from "./VirtualIdEditor";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import {
  leaveBalance,
  type AttendanceDay,
  type Employee,
  type EmployeeData,
  type LeaveBooking,
} from "./employeeData";

export type LoadEmployeeAttendance = (
  id: string,
  month: string,
) => Promise<AttendanceDay[]>;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function EmployeeDetails({
  employee,
  data,
  busy,
  loadAttendance,
  personalAPI,
  virtualIdAPI,
  onVirtualIdSaved,
  onPayroll,
  onSaved,
  onExpired,
  onBack,
  onEdit,
  onLeave,
  onCancel,
}: {
  employee: Employee;
  data: EmployeeData;
  busy: boolean;
  loadAttendance: LoadEmployeeAttendance;
  personalAPI: PersonalAPI;
  virtualIdAPI: VirtualIdAPI;
  onVirtualIdSaved: () => Promise<boolean>;
  onPayroll: () => void;
  onSaved: () => void;
  onExpired: () => void;
  onBack: () => void;
  onEdit: () => void;
  onLeave: (year: string) => void;
  onCancel: (booking: LeaveBooking) => void;
}) {
  const currentMonth = dateKey().slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [year, setYear] = useState(currentMonth.slice(0, 4));
  const [section, setSection] = useState<
    "attendance" | "leave" | "personal" | "virtual"
  >("attendance");
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{
    month: string;
    data: EmployeeData;
    attempt: number;
    rows?: AttendanceDay[];
    error?: string;
  }>();
  const current =
    result?.month === month &&
    result.data === data &&
    result.attempt === attempt
      ? result
      : undefined;

  useEffect(() => {
    if (section !== "attendance") return;
    let ignore = false;
    loadAttendance(employee.id, month).then(
      (rows) => {
        if (!ignore) setResult({ month, data, attempt, rows });
      },
      (error: unknown) => {
        if (ignore) return;
        const message =
          error instanceof Error ? error.message : "Couldn't load attendance.";
        if (message === "Sign in again") onExpired();
        else setResult({ month, data, attempt, error: message });
      },
    );
    return () => {
      ignore = true;
    };
  }, [attempt, data, employee.id, loadAttendance, month, onExpired, section]);

  const years = [
    ...new Set([
      currentMonth.slice(0, 4),
      year,
      ...data.leaves
        .filter((item) => item.id === employee.id)
        .map((item) => item.day.slice(0, 4)),
      ...data.allowances
        .filter((item) => item.id === employee.id)
        .map((item) => item.year),
    ]),
  ].sort((a, b) => b.localeCompare(a));
  const balance = leaveBalance(data, employee.id, year);
  const bookings = data.leaves.filter(
    (item) => item.id === employee.id && item.day.startsWith(year),
  );
  const schedule =
    employee.start +
    " – " +
    employee.end +
    (employee.end < employee.start ? " next day" : "");
  const daysOff = employee.off
    .split(",")
    .filter(Boolean)
    .map((day) => WEEKDAYS[Number(day)])
    .join(", ");
  const fields = [
    ["Shift", employee.shift + " · " + schedule],
    ["Weekly days off", daysOff || "None"],
    ["Start date", pretty(employee.joined)],
    ["Fingerprint", employee.enrolled ? "Enrolled" : "Not enrolled"],
    ["Phone", employee.phone ? "+" + employee.phone : "No phone saved"],
    ["Paid leave · " + year, balance.remaining + " days left"],
  ];

  return (
    <div className="space-y-5">
      <Button variant="ghost" onClick={onBack} className="-ml-2">
        <ArrowLeft size={16} aria-hidden="true" /> Back to employees
      </Button>
      <Card className="space-y-5">
        <header className="items-center justify-between">
          <div className="flex items-center flex-wrap gap-3">
            <Person x={employee} />
            <span className={"pill " + (employee.active ? "Open" : "")}>
              {employee.active ? "Active" : "Archived"}
            </span>
          </div>
          <Button variant="outline" disabled={busy} onClick={onEdit}>
            <Pencil size={15} aria-hidden="true" /> Edit employee
          </Button>
        </header>
        <dl className="grid grid-cols-2 md:grid-cols-3 gap-4 border-t pt-4">
          {fields.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {label}
              </dt>
              <dd className="mt-1 font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div
          className="flex flex-wrap gap-2"
          aria-label="Employee detail sections"
        >
          <Button
            variant={section === "attendance" ? "default" : "outline"}
            aria-pressed={section === "attendance"}
            onClick={() => setSection("attendance")}
          >
            Attendance
          </Button>
          <Button
            variant={section === "leave" ? "default" : "outline"}
            aria-pressed={section === "leave"}
            onClick={() => setSection("leave")}
          >
            Leave history
          </Button>
          <Button
            variant={section === "personal" ? "default" : "outline"}
            aria-pressed={section === "personal"}
            onClick={() => setSection("personal")}
          >
            Personal details
          </Button>
          <Button
            variant={section === "virtual" ? "default" : "outline"}
            aria-pressed={section === "virtual"}
            onClick={() => setSection("virtual")}
          >
            Virtual ID
          </Button>
          <Button variant="outline" onClick={onPayroll}>
            Salary &amp; payroll
          </Button>
        </div>
        {(section === "attendance" || section === "leave") && (
          <label>
            {section === "attendance" ? "Attendance month" : "Leave year"}
            {section === "attendance" ? (
              <Input
                type="month"
                min={employee.joined.slice(0, 7)}
                max={currentMonth}
                value={month}
                onChange={(event) => {
                  const value = event.target.value;
                  if (
                    /^\d{4}-\d{2}$/.test(value) &&
                    value >= employee.joined.slice(0, 7) &&
                    value <= currentMonth
                  ) {
                    setMonth(value);
                    setYear(value.slice(0, 4));
                  }
                }}
              />
            ) : (
              <NativeSelect
                value={year}
                onChange={(event) => setYear(event.target.value)}
              >
                {years.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </NativeSelect>
            )}
          </label>
        )}
      </div>
      {section === "virtual" ? (
        <VirtualIds
          id={employee.id}
          api={virtualIdAPI}
          onExpired={onExpired}
          onSaved={onVirtualIdSaved}
          revision={data}
        />
      ) : section === "personal" ? (
        <PersonalDetails
          id={employee.id}
          api={personalAPI}
          onExpired={onExpired}
          onSaved={onSaved}
        />
      ) : section === "attendance" ? (
        current?.rows ? (
          <EmployeeAttendance rows={current.rows} />
        ) : (
          <Card>
            {current?.error ? (
              <div className="flex items-center justify-between gap-3">
                <p role="alert">{current.error}</p>
                <Button variant="outline" onClick={() => retry(attempt + 1)}>
                  Retry
                </Button>
              </div>
            ) : (
              <p role="status">Loading attendance…</p>
            )}
          </Card>
        )
      ) : (
        <Card>
          <header className="mb-4 items-center justify-between">
            <div>
              <h2 className="mb-1">Approved leave · {year}</h2>
              <p>
                {balance.used} of {balance.allowance} paid days booked ·{" "}
                {balance.remaining} remaining
              </p>
            </div>
            <Button variant="outline" onClick={() => onLeave(year)}>
              Manage leave
            </Button>
          </header>
          <LeaveHistory {...{ bookings, onCancel, busy }} />
        </Card>
      )}
    </div>
  );
}
