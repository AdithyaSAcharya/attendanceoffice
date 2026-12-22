import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Pencil,
  ChevronRight,
  CalendarCheck,
  IdCard,
  ShieldCheck,
  Wallet,
  Clock,
} from "lucide-react";
import { dateKey } from "../shared/domain";
import { Person, pretty } from "./Attendance";
import { EmployeeAttendance } from "./EmployeeAttendance";
import { PersonalDetails, type PersonalAPI } from "./PersonalDetails";
import { LeaveHistory } from "./LeaveHistory";
import { DetailPage, PageGuide, pageGuides } from "./components/PageLayout";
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
  onEnrollment,
  onArchive,
  onMessage,
  canEnroll,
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
  onEnrollment: () => void;
  onArchive: () => void;
  onMessage: () => void;
  canEnroll: boolean;
}) {
  const currentMonth = dateKey().slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [year, setYear] = useState(currentMonth.slice(0, 4));
  const [section, setSection] = useState<
    "overview" | "attendance" | "leave" | "personal" | "virtual"
  >("overview");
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

  function backToProfile() {
    setSection("overview");
    window.scrollTo(0, 0);
  }
  function openSection(value: typeof section) {
    setSection(value);
    window.scrollTo(0, 0);
  }
  if (section === "personal")
    return (
      <PersonalDetails
        id={employee.id}
        api={personalAPI}
        onExpired={onExpired}
        onSaved={onSaved}
        onBack={backToProfile}
      />
    );
  if (section === "virtual")
    return (
      <VirtualIds
        id={employee.id}
        api={virtualIdAPI}
        onExpired={onExpired}
        onSaved={onVirtualIdSaved}
        revision={data}
        onBack={backToProfile}
      />
    );
  if (section === "attendance")
    return (
      <DetailPage
        title="Employee attendance"
        context={employee.name + " · " + employee.id}
        backLabel="Back to employee profile"
        onBack={backToProfile}
        wide
        guide={{
          description: "Review monthly attendance for this employee.",
          actions: [
            "See the daily status, check-in and check-out",
            "Review worked time, breaks and overtime",
            "Choose a month to view historical attendance",
          ],
        }}
      >
        <Card className="flex items-end justify-between gap-3">
          <div>
            <h2 className="mb-1">Attendance records</h2>
            <p>
              {employee.name} · {employee.department}
            </p>
          </div>
          <label>
            Attendance month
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
          </label>
        </Card>
        {current?.rows ? (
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
        )}
      </DetailPage>
    );
  if (section === "leave")
    return (
      <DetailPage
        title="Employee leave history"
        context={employee.name + " · " + employee.id}
        backLabel="Back to employee profile"
        onBack={backToProfile}
        wide
        guide={{
          description:
            "View the employee's approved leave bookings and annual balance.",
          actions: [
            "Choose a leave year",
            "Review paid and unpaid leave bookings",
            "Manage the allowance or cancel an approved leave booking",
          ],
        }}
      >
        <Card className="space-y-4">
          <header className="items-end justify-between">
            <div>
              <h2 className="mb-1">Leave balance</h2>
              <p>
                {balance.used} booked of {balance.allowance} paid days ·{" "}
                {balance.remaining} remaining
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label>
                Leave year
                <NativeSelect
                  aria-label="Leave year"
                  value={year}
                  onChange={(event) => setYear(event.target.value)}
                >
                  {years.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </NativeSelect>
              </label>
              <Button variant="outline" onClick={() => onLeave(year)}>
                Manage leave
              </Button>
            </div>
          </header>
          <LeaveHistory {...{ bookings, onCancel, busy }} />
        </Card>
      </DetailPage>
    );
  const sections = [
    {
      label: "Attendance",
      description: "Monthly daily records, work hours and overtime",
      icon: Clock,
      open: () => openSection("attendance"),
    },
    {
      label: "Leave history",
      description: "Approved leave and annual paid-day balance",
      icon: CalendarCheck,
      open: () => openSection("leave"),
    },
    {
      label: "Personal details",
      description: "Protected identification and bank details",
      icon: ShieldCheck,
      open: () => openSection("personal"),
    },
    {
      label: "Virtual ID",
      description: "Employee card, photo and blood group",
      icon: IdCard,
      open: () => openSection("virtual"),
    },
    {
      label: "Salary & payroll",
      description: "Salary grade, monthly pay and payment history",
      icon: Wallet,
      open: onPayroll,
    },
  ];
  return (
    <div className="space-y-5">
      <Button variant="ghost" onClick={onBack} className="-ml-2">
        <ArrowLeft size={16} /> Back to employees
      </Button>
      <PageGuide guide={pageGuides["Employee details"]} />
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
        <div className="flex flex-wrap gap-2 border-t pt-4 items-center">
          {canEnroll && !!employee.active && (
            <Button variant="outline" disabled={busy} onClick={onEnrollment}>
              {employee.enrolled ? "Remove fingerprint" : "Enroll fingerprint"}
            </Button>
          )}
          {!!employee.active && employee.phone && (
            <Button variant="outline" disabled={busy} onClick={onMessage}>
              WhatsApp message
            </Button>
          )}
          <Button
            variant="ghost"
            disabled={busy}
            className="ml-auto"
            onClick={onArchive}
          >
            {employee.active ? "Archive employee" : "Activate employee"}
          </Button>
        </div>
      </Card>

      <section aria-label="Employee detail sections" className="space-y-3">
        <h2 className="mb-0">Employee records</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {sections.map(({ label, description, icon: Icon, open }) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              onClick={open}
              className="rounded-xl border bg-white dark:bg-slate-900 p-4 flex items-center gap-3 text-left shadow-sm hover:border-teal-500 focus-visible:ring-2 focus-visible:ring-teal-500"
            >
              <span className="flex items-center justify-center shrink-0 h-10 w-10 rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                <Icon size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block font-semibold">{label}</strong>
                <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {description}
                </span>
              </span>
              <ChevronRight size={17} className="shrink-0 text-slate-400" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
