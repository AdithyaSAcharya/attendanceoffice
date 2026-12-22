import { Payroll, type PayrollAPI } from "./Payroll";
import type { PersonalAPI } from "./PersonalDetails";
import { Wallet, IdCard } from "lucide-react";
import { VirtualIds } from "./VirtualIds";
import type { VirtualIdAPI } from "./VirtualIdEditor";
import { Rules, BreakEditor, BreakWarnings } from "./Office";
import {
  EmployeeDetails,
  type LoadEmployeeAttendance,
} from "./EmployeeDetails";
import { Leave } from "./Leave";
import { MonthEndReview, type LoadMonthReview } from "./MonthEndReview";
import type { MonthAssistant } from "./ReviewAssistant";
import { MessageDraft, type Reminder } from "./MessageDraft";
import type { AssistResult, ReviewFilter } from "../shared/monthReview";
import type { LoadLeavePreview } from "./LeaveApproval";
import { employeeMatches, type Employee } from "./employeeData";
import { CalendarCheck, ClipboardCheck } from "lucide-react";
const punchLabel = (v: string) =>
  v?.startsWith("Lunch") ? v : "Check " + v?.toLowerCase();
import {
  Plus,
  Eye,
  EyeOff,
  X,
  Settings,
  Database,
  SunMoon as Theme,
  CheckCircle2,
  ChevronRight,
} from "lucide-react";
import { Attendance, Person, Find, pretty } from "./Attendance";
import {
  CalendarDays,
  Users,
  LayoutDashboard,
  History,
  ChartColumn,
  ShieldCheck,
} from "lucide-react";
import React, { useState, useEffect, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { create } from "zustand";
import {
  Fingerprint,
  Clock3,
  LockKeyhole,
  SunMoon,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import {
  dateKey,
  offset,
  minutes,
  type AssistantRequest,
} from "../shared/domain";
import "./styles.css";
const useView = create<{ page: string; go: (page: string) => void }>((set) => ({
  page: "Station",
  go: (page) => set({ page }),
}));
const invoke = async (op: string, data = {}) => {
  const result = await (window as any).clock.invoke({ ...data, op });
  if (result.error) throw Error(result.error);
  return result.value;
};
const personalAPI: PersonalAPI = {
  load: (id) => invoke("personalSummary", { id }),
  save: (id, patch) => invoke("personalSave", { id, patch }),
};
const virtualIdAPI: VirtualIdAPI = {
  load: (id) => invoke("virtualIds", { id }),
  save: (id, fields) => invoke("virtualIdSave", { id, fields }),
  photo: (id) => invoke("virtualIdPhoto", { id }),
  removePhoto: (id) => invoke("virtualIdRemovePhoto", { id }),
};
const payrollAPI: PayrollAPI = {
  load: (month) => invoke("payrollReview", { month }),
  plan: (plan) => invoke("salaryPlan", { plan }),
  assign: (value) => invoke("salaryAssign", value),
  adjust: (value) => invoke("salaryAdjust", value),
  approve: (month) => invoke("payrollApprove", { month }),
  excel: (month) => invoke("payrollExcel", { month }),
  slip: (month, id) => invoke("payrollSlip", { month, id }),
  recordPayment: (payment) => invoke("payrollRecordPayment", { payment }),
  clearPayment: (month, id, reason) =>
    invoke("payrollClearPayment", { month, id, reason }),
};
async function invokeAssistant<T>(
  request: AssistantRequest,
): Promise<AssistResult<T>> {
  const result = await (window as any).clock.assist(request);
  if (result.error) throw Error(result.error);
  return result.value;
}
const loadMonthReview: LoadMonthReview = (scope) =>
  invoke("monthReview", scope);
const monthAssistant: MonthAssistant = {
  summarize: (scope) =>
    invokeAssistant<string>({ op: "summarizeMonth", ...scope }),
  find: (question) =>
    invokeAssistant<ReviewFilter | null>({ op: "findRecords", question }),
};
const generateReminder = (reminder: Reminder) =>
  invokeAssistant<string>({ op: "draftReminder", ...reminder });

const loadEmployeeAttendance: LoadEmployeeAttendance = (employee, month) =>
  invoke("report", { employee, day: month + "-01", period: "Monthly" });
const loadLeavePreview: LoadLeavePreview = (range) =>
  invoke("leavePreview", range);
const LEAVE_FEEDBACK: Record<string, string> = {
  allowance: "Leave allowance updated",
  leave: "Leave approved",
  cancelLeave: "Leave cancelled",
};

function Grid({ rows }: { rows: any[] }) {
  return rows.length ? (
    <table className="w-full">
      <thead>
        <tr>
          {Object.keys(rows[0]).map((k) => (
            <th key={k}>{k}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {Object.entries(r).map(([k, v]) => (
              <td key={k}>{v as React.ReactNode}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <p>No records to display.</p>
  );
}
function Time() {
  const [now, set] = useState(new Date());
  useEffect(() => {
    const i = setInterval(() => set(new Date()), 1000);
    return () => clearInterval(i);
  }, []);
  return (
    <>
      <h1 className="text-6xl tabular-nums">
        {now.toLocaleTimeString("en-GB")}
      </h1>
      <p>{now.toLocaleDateString("en-IN", { dateStyle: "full" })}</p>
    </>
  );
}
function Dialog({ children, title, close }: any) {
  const ref = React.useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="rounded-2xl bg-white dark:bg-slate-900 dark:text-white shadow-xl p-6 w-[500px] max-w-[94vw] backdrop:bg-slate-950/45"
    >
      <header className="items-center justify-between mb-5">
        <h2 className="mb-0 text-xl">{title}</h2>
        <Button
          aria-label="Close"
          variant="ghost"
          className="px-2"
          onClick={close}
        >
          <X size={20} />
        </Button>
      </header>
      {children}
    </dialog>
  );
}
function PasswordField({ name, label }: { name: string; label: string }) {
  const [visible, toggle] = useState(false);
  useEffect(() => {
    const mask = () => toggle(false);
    window.addEventListener("blur", mask);
    return () => window.removeEventListener("blur", mask);
  }, []);
  return (
    <div className="space-y-1">
      <label htmlFor={"pw-" + name}>{label}</label>
      <div className="relative">
        <Input
          id={"pw-" + name}
          className="pr-12"
          type={visible ? "text" : "password"}
          required
          name={name}
          minLength={12}
          maxLength={128}
        />
        <Button
          type="button"
          variant="ghost"
          aria-label={(visible ? "Hide " : "Show ") + label}
          title={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          onClick={() => toggle(!visible)}
          className="absolute right-0 top-0 px-3"
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </Button>
      </div>
    </div>
  );
}
function ShiftTimes({ edit }: any) {
  const [start, A] = useState(edit.start || "09:00"),
    [end, B] = useState(edit.end || "18:00");
  const span = (minutes(end) - minutes(start) + 1440) % 1440;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <label>
          Starts
          <Input
            type="time"
            required
            name="start"
            value={start}
            onChange={(e) => A(e.target.value)}
          />
        </label>
        <label>
          Ends
          <Input
            type="time"
            required
            name="end"
            value={end}
            onChange={(e) => B(e.target.value)}
          />
        </label>
      </div>
      <div
        role="status"
        className="rounded-lg bg-teal-50 p-3 text-teal-900 dark:bg-teal-950 dark:text-teal-100"
      >
        {!start || !end ? (
          "Enter both times"
        ) : span ? (
          <>
            <strong>
              {end < start ? "Ends next day" : "Ends same day"} ·{" "}
              {Math.floor(span / 60)}h {span % 60}m
            </strong>
            {end < start && (
              <div className="text-xs mt-1">
                Reports and days off use the shift start date.
              </div>
            )}
          </>
        ) : (
          "Start and end must be different."
        )}
      </div>
    </>
  );
}
function NightDates({ edit }: any) {
  const day = edit.date,
    next = offset(day, 1);
  return (
    <div className="grid grid-cols-2 gap-3">
      {["inDate", "outDate"].map((k) => (
        <label key={k}>
          {k === "inDate" ? "Check-in date" : "Check-out date"}
          <NativeSelect
            name={k}
            defaultValue={edit[k] || (k === "inDate" ? day : next)}
          >
            <option value={day}>{pretty(day)}</option>
            <option value={next}>{pretty(next)} · next day</option>
          </NativeSelect>
        </label>
      ))}
    </div>
  );
}
function App() {
  const { page, go } = useView();
  const [status, S] = useState<any>({}),
    [db, D] = useState<any>({}),
    [rows, R] = useState<any[]>([]),
    [msg, M] = useState(""),
    [busy, B] = useState(false),
    [edit, E] = useState<any>({}),
    [filter, F] = useState({ day: dateKey(), period: "Daily" }),
    [sample, A] = useState("");
  const [tab, T] = useState("Shifts"),
    [archived, archive] = useState(false);
  const [search, searchFor] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [leaveYear, setLeaveYear] = useState("");
  function open(p: string, v: any = {}) {
    go(p);
    archive(false);
    T("Shifts");
    M("");
    E(v);
    searchFor("");
    setSelectedEmployeeId("");
    setLeaveYear("");
    window.scrollTo(0, 0);
  }
  const clear = useCallback(() => {
    D({});
    setHistoryQuery("");
    archive(false);
    T("Shifts");
    searchFor("");
    F({ day: dateKey(), period: "Daily" });
    R([]);
    E({});
    A("");
    setSelectedEmployeeId("");
    setLeaveYear("");
    go("Station");
  }, [go]);
  async function execute(fn: () => Promise<unknown>): Promise<boolean> {
    if (busy) return false;
    B(true);
    M("");
    try {
      await fn();
      return true;
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : "Operation failed. Please try again.";
      M(message);
      if (message === "Sign in again") clear();
      return false;
    } finally {
      B(false);
    }
  }
  async function refresh() {
    const s = await invoke("status");
    S(s);
    if (s.admin) {
      const review = await invoke("review");
      const report = await invoke("report", filter);
      D(review);
      R(report);
    } else clear();
  }
  useEffect(() => {
    document.documentElement.classList.toggle(
      "dark",
      localStorage.theme === "dark",
    );
    execute(refresh);
  }, []);
  useEffect(() => {
    if (!db.people) return;
    const timer = setTimeout(() => {
      clear();
      invoke("lock").catch(() => {});
    }, 300000);
    return () => clearTimeout(timer);
  }, [db, clear]);
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => M(""), 6500);
    return () => clearTimeout(id);
  }, [msg]);
  const action = (op: string, data = {}) =>
    execute(async () => {
      const result = await invoke(op, data);
      if (op === "scan") {
        A("");
        M(result);
        return;
      }
      if (op === "report") {
        R(result);
        F(data as typeof filter);
        return;
      }
      if (result === "saved") {
        M("File saved");
        return;
      }
      if (op === "password") {
        clear();
        M("Password updated. Sign in again.");
        return;
      }
      if (op === "message") {
        E({});
        return;
      }
      if (
        ["xlsx", "csv", "backup"].includes(op) ||
        (op === "external" && !result)
      )
        return;
      if (op === "restore" && !result) return;
      E({});
      await refresh();
      if (["login", "setup"].includes(op)) go("Attendance");
      else if (op !== "lock")
        M(
          result === "restored"
            ? "Backup restored. Sign in again."
            : op === "manual"
              ? "Manual entry recorded at " + result
              : (LEAVE_FEEDBACK[op] ?? "Saved"),
        );
    });
  const kind = edit.kind;
  function show(kind: string, item: any = {}) {
    M("");
    E({ ...item, kind });
  }
  const close = () => {
    if (!busy) {
      E({});
      M("");
    }
  };
  const submit = (op: string) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      v: any = Object.fromEntries(form);
    if (op === "lunch") v.seq = v.seq ? Number(v.seq) : undefined;
    if (op === "lunch" || op === "cancelLeave")
      return action(op, { ...v, id: edit.id, day: edit.date || edit.day });
    if (op === "employee") {
      v.editing = !!edit.id;
      v.phone = v.phone.replace(/[ +()-]/g, "");
      if (v.phone && !/^\d{8,15}$/.test(v.phone))
        return M("Include the country code and 8–15 digits.");
    }
    if (op === "shift") {
      if (!edit.name && db.shifts.some((x: any) => x.name === v.name.trim()))
        return M("That shift exists. Choose Edit to change it.");
      v.off = form.getAll("off").join(",");
    }
    if (
      op === "department" &&
      db.departments.some(
        (x: any) => x.name.toLowerCase() === v.name.trim().toLowerCase(),
      )
    )
      return M("This department already exists.");
    if (
      op === "holiday" &&
      db.holidays.some((x: any) => x.day === v.day) &&
      !confirm("Replace the holiday on this date?")
    )
      return;
    if (["password", "setup"].includes(op) && v.password !== v.confirm)
      return M("The passwords do not match.");
    if (op === "correct") {
      v.id = edit.id;
      v.day = edit.date;
      if (
        v.departure &&
        (v.outDate || v.day) + v.departure <= (v.inDate || v.day) + v.arrival
      )
        return M("Check-out must be later than check-in.");
    }
    if (op === "message") v.id = edit.id;
    action(op, v);
  };
  const admin = !!db.people;
  const field = (
    key: string,
    label: string,
    type = "text",
    value = "",
    optional = false,
  ) =>
    type === "password" ? (
      <PasswordField name={key} label={label} />
    ) : (
      <label>
        {label}
        <Input
          name={key}
          type={type}
          required={!optional}
          defaultValue={value}

          maxLength={80}
          max={key === "joined" ? dateKey() : undefined}
        />
      </label>
    );
  const choose = (key: string, title: string, items: any[], value: string) => (
    <label>
      {title}
      <NativeSelect name={key} defaultValue={value}>
        {items.map((x) => (
          <option key={x.name}>{x.name}</option>
        ))}
      </NativeSelect>
    </label>
  );
  const theme = (
    <Button
      variant="ghost"
      title="Switch theme"
      aria-label="Switch theme"
      className="px-3"
      onClick={() =>
        (localStorage.theme = document.documentElement.classList.toggle("dark")
          ? "dark"
          : "light")
      }
    >
      <Theme size={19} />
    </Button>
  );
  const brand = (
    <div className="flex items-center gap-2.5 text-xl tracking-tight font-bold">
      <span className="bg-teal-400 text-teal-950 rounded-xl p-1.5">
        <Clock3 size={23} />
      </span>
      Clockdesk
    </div>
  );
  const mode = status.demo
    ? "Training · simulated scans"
    : status.reader === "Reader unavailable"
      ? "Manual attendance"
      : status.reader;
  const nav = [
    "Attendance",
    "Employees",
    "Virtual IDs",
    "Schedule",
    "Leave",
    "Reports",
    "Month end",
    "Payroll",
    "History",
    "Settings",
  ];
  const headings = [
    "Today’s attendance",
    "Employees",
    "Virtual IDs",
    "Work schedule",
    "Leave management",
    "Attendance reports",
    "Month-end review",
    "Payroll",
    "Change history",
    "Settings",
  ];
  const icons = [
    LayoutDashboard,
    Users,
    IdCard,
    CalendarDays,
    CalendarCheck,
    ChartColumn,
    ClipboardCheck,
    Wallet,
    History,
    Settings,
  ];
  const names = [
    "Today",
    "Employees",
    "Virtual IDs",
    "Schedule",
    "Leave",
    "Reports",
    "Month end",
    "Payroll",
    "History",
    "Settings",
  ];
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const title: Record<string, string> = {
    cancelLeave: "Cancel leave?",
    lunch: "Correct lunch",
    manual: punchLabel(edit.direction) + "?",
    correct: "Edit attendance",
    employee: edit.id ? "Edit employee" : "Add employee",
    message: "WhatsApp message",
    shift: edit.name ? "Edit shift" : "Add shift",
    department: "Add department",
    holiday: "Add holiday",
    password: "Change password",
  };
  const ready = status.demo || status.reader === "Reader connected";
  const access = page === "Access" || status.setup || !ready;
  const notification =
    msg ||
    (busy &&
      (kind === "enroll" ? "Place a finger on the reader…" : "Please wait…"));
  const roster: Employee[] = admin ? db.people : [];
  const people = roster.filter(
    (employee) =>
      !!employee.active !== archived && employeeMatches(employee, search),
  );
  const selectedEmployee =
    page === "Employees"
      ? roster.find((employee) => employee.id === selectedEmployeeId)
      : undefined;
  return (
    <>
      {!admin ? (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-slate-50 to-blue-50 dark:from-slate-950 dark:via-slate-900 dark:to-teal-950 p-8">
          <header className="items-center">
            {brand}
            <span className="ml-auto text-xs">{mode}</span>
            {theme}
            <Button variant="outline" onClick={() => execute(refresh)}>
              <RefreshCw size={16} />
              Refresh
            </Button>
            {ready && !status.setup && (
              <Button onClick={() => go(access ? "Station" : "Access")}>
                {access ? "Station" : "Admin"}
              </Button>
            )}
          </header>
          <Card className="mx-auto max-w-md mt-[10vh] p-8 space-y-6">
            {access ? (
              <>
                <LockKeyhole className="text-teal-600" size={30} />
                <h1>{status.setup ? "Set up Clockdesk" : "Admin sign in"}</h1>
                <p>
                  {status.setup
                    ? "Create a password with at least 12 characters. Keep it safe."
                    : "Sign in to manage attendance on this computer."}
                </p>
                <form
                  className="stack"
                  key={String(status.setup)}
                  onSubmit={submit(status.setup ? "setup" : "login")}
                >
                  {field("operator", "Your name for the audit history")}
                  {field("password", "Password", "password")}
                  {status.setup &&
                    field("confirm", "Confirm password", "password")}
                  <Button disabled={busy}>
                    {status.setup ? "Create account" : "Sign in"}
                  </Button>
                </form>
              </>
            ) : (
              <div className="text-center space-y-5">
                <Time />
                <Fingerprint size={82} className="mx-auto text-teal-600" />
                <p>
                  {status.demo
                    ? "Training only. Enter a synthetic ID."
                    : "Select an action, then scan your finger."}
                </p>
                {status.demo && (
                  <Input
                    placeholder="Synthetic ID"
                    value={sample}
                    onChange={(e) => A(e.target.value)}
                  />
                )}
                <div className="grid grid-cols-2 gap-3">
                  {["In", "Out", "Lunch out", "Lunch in"].map((direction) => (
                    <Button
                      disabled={busy}
                      key={direction}
                      variant={direction === "In" ? "default" : "outline"}
                      onClick={() =>
                        action("scan", {
                          direction,
                          ...(status.demo ? { sample } : {}),
                        })
                      }
                    >
                      {punchLabel(direction)}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <>
          <aside className="fixed inset-y-0 left-0 w-48 xl:w-56 overflow-y-auto bg-[#102e30] text-white py-7 px-4 flex flex-col gap-8">
            <div className="pl-2">{brand}</div>
            <nav className="grid gap-1">
              {nav.map((p, i) => {
                const Icon = icons[i];
                return (
                  <Button
                    key={p}
                    aria-current={page === p ? "page" : undefined}
                    variant="ghost"
                    className={
                      "justify-start gap-3 h-11 px-3 rounded-lg hover:bg-white/10 dark:hover:bg-white/10 " +
                      (page === p
                        ? "bg-teal-300/15 text-teal-200"
                        : "text-slate-200")
                    }
                    onClick={() => open(p)}
                  >
                    <Icon size={18} />
                    {names[i]}
                  </Button>
                );
              })}
            </nav>
            <div className="mt-auto text-xs px-2 text-teal-100/80 space-y-3">
              <div className="flex gap-2 items-center">
                <Database size={16} />
                Saved on this computer
              </div>
              <div className="border-t border-white/15 pt-4 text-white">
                <strong className="break-words">{db.operator} · Admin</strong>
                <p className="text-teal-100/80 mt-1">{mode}</p>
              </div>
            </div>
            <Button
              className="bg-white/10 hover:bg-white/20"
              onClick={() => action("lock")}
            >
              <LockKeyhole size={16} />
              Lock screen
            </Button>
          </aside>
          <main className="ml-48 xl:ml-56 p-6 xl:p-9 space-y-5">
            <header className="items-center flex-nowrap">
              <div className="mr-auto">
                <p className="mb-1 text-[13px]">
                  {new Date().toLocaleDateString("en-GB", {
                    dateStyle: "full",
                  })}
                </p>
                <h1>
                  {selectedEmployee
                    ? "Employee details"
                    : headings[nav.indexOf(page)]}
                </h1>
              </div>
              {theme}
              <Button
                variant="ghost"
                aria-label="Refresh"
                title="Refresh"
                className="px-2"
                onClick={() => execute(refresh)}
              >
                <RefreshCw size={17} />
              </Button>
              {["Attendance", "Employees"].includes(page) &&
                !selectedEmployee && (
                  <Button onClick={() => show("employee")}>
                    <Plus size={17} />
                    Add employee
                  </Button>
                )}
            </header>
            <BreakWarnings db={db} open={show} />
            {db.externalStatus === "Unavailable" && (
              <p role="alert" className="text-amber-700 dark:text-amber-300">
                External backup unavailable. Reconnect the drive and refresh to
                retry.
              </p>
            )}
            {db.backup === "Failed" && (
              <p role="alert" className="text-red-500">
                Daily backup failed. Save a copy in Settings.
              </p>
            )}
            {["Attendance", "Reports"].includes(page) && (
              <Attendance
                key={page}
                report={page === "Reports"}
                {...{ db, rows, action, filter, busy }}
                open={show}
              />
            )}
            {selectedEmployee && (
              <EmployeeDetails
                key={selectedEmployee.id}
                employee={selectedEmployee}
                data={db}
                busy={busy}
                loadAttendance={loadEmployeeAttendance}
                personalAPI={personalAPI}
                virtualIdAPI={virtualIdAPI}
                onVirtualIdSaved={() => execute(refresh)}
                onSaved={() => void execute(refresh)}
                onPayroll={() => {
                  open("Payroll");
                  setSelectedEmployeeId(selectedEmployee.id);
                }}
                onExpired={clear}
                onBack={() => setSelectedEmployeeId("")}
                onEdit={() => show("employee", selectedEmployee)}
                onLeave={(year) => {
                  open("Leave");
                  setSelectedEmployeeId(selectedEmployee.id);
                  setLeaveYear(year);
                }}
                onCancel={(booking) => show("cancelLeave", booking)}
              />
            )}
            {page === "Employees" && !selectedEmployee && (
              <Card>
                <header className="items-center mb-4">
                  <Find q={search} set={searchFor} />
                  <Button
                    className="ml-auto"
                    variant={archived ? "ghost" : "outline"}
                    onClick={() => archive(false)}
                  >
                    Active
                  </Button>
                  <Button
                    variant={archived ? "outline" : "ghost"}
                    onClick={() => archive(true)}
                  >
                    Archived
                  </Button>
                </header>
                <Grid
                  rows={people.map((e) => ({
                    employee: (
                      <button
                        type="button"
                        className="flex items-center gap-2 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 hover:underline"
                        aria-label={
                          "View details for " + e.name + " (" + e.id + ")"
                        }
                        onClick={() => {
                          setSelectedEmployeeId(e.id);
                          window.scrollTo(0, 0);
                        }}
                      >
                        <Person x={e} />
                        <ChevronRight
                          size={15}
                          aria-hidden="true"
                          className="shrink-0 text-teal-600"
                        />
                      </button>
                    ),
                    shift: e.shift,
                    joined: pretty(e.joined),
                    actions: (
                      <>
                        <Button
                          variant="outline"
                          onClick={() => show("employee", e)}
                        >
                          Edit
                        </Button>{" "}
                        {e.phone && e.active === 1 && (
                          <Button
                            variant="ghost"
                            onClick={() => show("message", e)}
                          >
                            WhatsApp
                          </Button>
                        )}{" "}
                        <Button
                          variant="ghost"
                          onClick={() => {
                            if (
                              archived ||
                              confirm(
                                "Archive " +
                                  e.name +
                                  " and remove any saved fingerprint? Past attendance stays available.",
                              )
                            )
                              action(archived ? "activate" : "archive", {
                                id: e.id,
                              });
                          }}
                        >
                          {archived ? "Activate" : "Archive"}
                        </Button>
                      </>
                    ),
                    ...(ready && !archived
                      ? {
                          fingerprint: (
                            <Button
                              variant="outline"
                              onClick={() => {
                                if (
                                  !e.enrolled ||
                                  confirm("Remove fingerprint?")
                                )
                                  action(e.enrolled ? "remove" : "enroll", {
                                    id: e.id,
                                  });
                              }}
                            >
                              {e.enrolled ? "Remove" : "Enroll"}
                            </Button>
                          ),
                        }
                      : {}),
                  }))}
                />
              </Card>
            )}
            {page === "Schedule" && (
              <Card>
                <header className="items-center mb-5">
                  {["Shifts", "Departments", "Holidays"].map((n) => (
                    <Button
                      key={n}
                      variant={tab === n ? "default" : "ghost"}
                      onClick={() => T(n)}
                    >
                      {n}
                    </Button>
                  ))}
                  <Button
                    className="ml-auto"
                    variant="outline"
                    onClick={() => show(tab.slice(0, -1).toLowerCase())}
                  >
                    <Plus size={16} />
                    Add {tab.slice(0, -1).toLowerCase()}
                  </Button>
                </header>
                {tab === "Shifts" ? (
                  <Grid
                    rows={db.shifts.map((v: any) => ({
                      shift: v.name,
                      hours:
                        v.start +
                        " – " +
                        v.end +
                        (v.end < v.start ? " · next day" : ""),
                      "Weekly days off":
                        weekdays
                          .filter((_, i) => v.off.includes(String(i)))
                          .join(", ") || "None",
                      actions: (
                        <>
                          <Button
                            variant="outline"
                            onClick={() => show("shift", v)}
                          >
                            Edit
                          </Button>
                          {v.name !== "Standard" && (
                            <Button
                              variant="ghost"
                              onClick={() =>
                                confirm("Delete this shift?") &&
                                action("deleteShift", v)
                              }
                            >
                              Delete
                            </Button>
                          )}
                        </>
                      ),
                    }))}
                  />
                ) : tab === "Departments" ? (
                  <Grid
                    rows={db.departments.map((d: any) => ({
                      department: d.name,
                      employees: db.people.filter(
                        (e: any) => e.department === d.name,
                      ).length,
                      action:
                        d.name === "General" ? (
                          "Default"
                        ) : (
                          <Button
                            variant="ghost"
                            onClick={() =>
                              confirm("Remove this department?") &&
                              action("deleteDepartment", d)
                            }
                          >
                            Remove
                          </Button>
                        ),
                    }))}
                  />
                ) : db.holidays.length ? (
                  <Grid
                    rows={db.holidays.map((v: any) => ({
                      date: pretty(v.day),
                      holiday: v.name,
                      action: (
                        <Button
                          variant="ghost"
                          onClick={() =>
                            confirm("Remove this holiday?") &&
                            action("holiday", { day: v.day, name: "" })
                          }
                        >
                          Remove
                        </Button>
                      ),
                    }))}
                  />
                ) : (
                  <p>
                    No holidays yet. Add holidays before recording attendance
                    for those dates.
                  </p>
                )}
              </Card>
            )}
            {page === "History" && (
              <Card>
                <h2>Attendance and fingerprint history</h2>
                <p className="mb-4">
                  Search by employee, event, operator or reason. Operator names
                  are entered at sign-in. Times use this computer’s local clock.
                </p>
                <Input
                  type="search"
                  className="mb-4 max-w-md"
                  placeholder="Search history"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                />
                <div className="overflow-auto max-h-[62vh]">
                  <Grid
                    rows={db.audit
                      .filter((a: any) =>
                        [
                          a.id,
                          a.subject,
                          a.day,
                          a.actor,
                          a.method,
                          a.account,
                          a.action,
                          a.reason,
                        ]
                          .join(" ")
                          .toLowerCase()
                          .includes(historyQuery.trim().toLowerCase()),
                      )
                      .map((a: any) => {
                        const times = (s: string) => {
                          const v = JSON.parse(s);
                          if (v?.started)
                            return (
                              v.started.replace("T", " ") +
                              " – " +
                              (v.finished?.replace("T", " ") || "Open")
                            );
                          if (v?.kind) return v.kind;
                          if (v?.amount != null) return v.amount + " days";
                          if (v?.minimum != null)
                            return (
                              "Break min " +
                              v.minimum +
                              "m · Allowed " +
                              v.allowance +
                              "m · Half " +
                              v.half +
                              "m · Full " +
                              v.full +
                              "m · Grace " +
                              v.grace +
                              "m"
                            );
                          if (v?.half)
                            return (
                              "Half " +
                              v.half +
                              "m · Full " +
                              v.full +
                              "m · Grace " +
                              v.grace +
                              "m"
                            );
                          return v
                            ? v.arrival +
                                (v.inDate && v.inDate !== v.day
                                  ? " (+1)"
                                  : "") +
                                " – " +
                                (v.departure || "Open") +
                                (v.outDate && v.outDate !== v.day
                                  ? " (+1)"
                                  : "")
                            : "—";
                        };
                        return {
                          recorded: (
                            <>
                              <b>
                                {new Date(a.at).toLocaleTimeString("en-GB")}
                              </b>
                              <p>
                                {new Date(a.at).toLocaleDateString("en-GB")}
                              </p>
                            </>
                          ),
                          event: (
                            <>
                              {a.action || "Earlier entry"}
                              <p>{a.method || "Manual"}</p>
                            </>
                          ),
                          employee: (
                            <>
                              {a.subject ||
                                db.people.find((p: any) => p.id === a.id)
                                  ?.name ||
                                "Unknown"}
                              <p>{a.id}</p>
                            </>
                          ),
                          "Recorded by": (
                            <>
                              {a.actor || "Not recorded"}
                              <p>{a.account || "—"}</p>
                            </>
                          ),
                          reason: (
                            <div className="whitespace-normal break-words min-w-36 max-w-56">
                              {a.reason}
                            </div>
                          ),
                          date: pretty(a.day),
                          before: times(a.previous),
                          after: times(a.current),
                        };
                      })}
                  />
                </div>
              </Card>
            )}
            {page === "Virtual IDs" && (
              <VirtualIds
                api={virtualIdAPI}
                onExpired={clear}
                onSaved={() => execute(refresh)}
                revision={db}
              />
            )}
            {page === "Payroll" && (
              <Payroll
                api={payrollAPI}
                initialEmployee={selectedEmployeeId}
                onExpired={clear}
                onSaved={() => execute(refresh)}
                revision={db}
              />
            )}
            {page === "Month end" && (
              <MonthEndReview
                departments={db.departments}
                revision={db}
                busy={busy}
                loadReview={loadMonthReview}
                assistant={monthAssistant}
                onExpired={clear}
                onExport={(format, scope) =>
                  action(format, {
                    day: scope.month + "-01",
                    department: scope.department,
                    period: "Monthly",
                  })
                }
                onCorrect={(row) => show("correct", row)}
                onBreak={(row) => show("lunch", row)}
                onDraft={(row, issue) => {
                  const person = roster.find(
                    (entry) => entry.id === row.id && entry.active,
                  );
                  if (person)
                    show("message", {
                      ...person,
                      reminder: { id: row.id, day: row.date, issue },
                    });
                  else M("Choose an active employee for a reminder.");
                }}
              />
            )}
            {page === "Leave" && (
              <Leave
                data={db}
                initialEmployee={selectedEmployeeId}
                initialYear={leaveYear}
                busy={busy}
                loadPreview={loadLeavePreview}
                onExpired={clear}
                onProfile={(id) => {
                  open("Employees");
                  setSelectedEmployeeId(id);
                }}
                onApprove={(request) => action("leave", request)}
                onAllowance={(request) => action("allowance", request)}
                onCancel={(booking) => show("cancelLeave", booking)}
              />
            )}
            {page === "Settings" && (
              <>
                <Rules {...{ db, action, busy }} />
                <Card>
                  <h2>Backup and restore</h2>
                  <p>
                    Daily copy · {db.backup}. Clockdesk keeps seven dates on
                    this computer. Changes are backed up every minute while
                    running and on normal exit.
                  </p>
                  <p className="mt-2 mb-5">
                    Save a copy after work. Recovery requires the same computer
                    and user profile.
                  </p>
                  <Button onClick={() => action("backup")}>Save backup</Button>
                  <div className="border-t mt-5 pt-4">
                    <h2>Automatic external backup</h2>
                    <p>
                      Choose a folder on a USB drive. Clockdesk keeps one
                      encrypted file per date there and retries every minute
                      while running. External copies are kept until you remove
                      them.
                    </p>
                    <p className="my-3 break-all text-sm font-medium">
                      {db.externalStatus === "Unavailable"
                        ? "Drive or folder unavailable"
                        : db.externalStatus
                          ? "Copy saved · " + db.externalStatus
                          : "No folder selected"}
                    </p>
                    <Button
                      disabled={busy}
                      variant="outline"
                      onClick={() => action("external")}
                    >
                      {db.externalStatus
                        ? "Change folder"
                        : "Choose external folder"}
                    </Button>
                    {db.externalStatus && (
                      <Button
                        disabled={busy}
                        variant="ghost"
                        onClick={() => {
                          if (
                            confirm(
                              "Stop automatic external backups? Existing copies will be kept.",
                            )
                          )
                            action("disconnect");
                        }}
                      >
                        Stop external backups
                      </Button>
                    )}
                  </div>
                </Card>
                <Card>
                  <h2>Administrator password</h2>
                  <Button variant="outline" onClick={() => show("password")}>
                    Change password
                  </Button>
                </Card>
                <Card>
                  <h2>Restore a backup</h2>
                  <p className="mb-4">
                    Restoring replaces all records and the administrator
                    password. You can review the file choice before confirming.
                  </p>
                  <Button variant="outline" onClick={() => action("restore")}>
                    Choose backup…
                  </Button>
                </Card>
              </>
            )}
          </main>
          {kind && (
            <Dialog close={close} title={title[kind]}>
              <form
                className="stack"
                onSubmit={
                  kind === "manual"
                    ? (e) => {
                        e.preventDefault();
                        action("manual", {
                          id: edit.id,
                          direction: edit.direction,
                          expectedDay: edit.date,
                          reason: String(
                            new FormData(e.currentTarget).get("reason"),
                          ).trim(),
                        });
                      }
                    : submit(kind)
                }
              >
                {kind === "cancelLeave" && (
                  <>
                    <p>
                      {edit.id} · {edit.day} · Cancelling paid leave returns one
                      day to the balance.
                    </p>
                    {field("reason", "Reason for cancellation")}
                  </>
                )}
                {kind === "lunch" && (
                  <>
                    <Person x={edit} />
                    <BreakEditor edit={edit} />
                    {field("reason", "Reason for correction")}
                  </>
                )}
                {kind === "manual" && (
                  <>
                    <Person x={edit} />
                    {edit.overnight && (
                      <p>
                        Night shift · starts {pretty(edit.date)}, ends{" "}
                        {pretty(offset(edit.date, 1))} at {edit.shiftEnd}
                      </p>
                    )}
                    {edit.holiday && (
                      <p className="text-amber-700 dark:text-amber-300">
                        Holiday · {edit.holiday}. All completed work today
                        counts as overtime.
                      </p>
                    )}
                    <label>
                      Reason for manual{" "}
                      {punchLabel(edit.direction).toLowerCase()}
                      <Input
                        required
                        name="reason"
                        pattern=".*\S.*"
                        maxLength={80}
                        title="Enter a reason"
                        placeholder={
                          edit.holiday
                            ? "e.g. Approved holiday shift"
                            : "e.g. Reader unavailable"
                        }
                      />
                    </label>
                    <p className="text-xs">
                      History will include your reason, the time and your name (
                      {db.operator}).
                    </p>
                  </>
                )}
                {kind === "correct" && (
                  <>
                    <Person x={edit} />
                    {edit.overnight && (
                      <p>
                        Night shift · starts {pretty(edit.date)}, ends{" "}
                        {pretty(offset(edit.date, 1))} at {edit.shiftEnd}
                      </p>
                    )}
                    {edit.holiday && (
                      <p>
                        Holiday · {edit.holiday} · Completed hours count as
                        overtime.
                      </p>
                    )}
                    <p>
                      {pretty(edit.date)} · Leave check-out blank if still on
                      site.
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      {field("arrival", "Check-in", "time", edit.arrival)}
                      {field(
                        "departure",
                        "Check-out",
                        "time",
                        edit.departure,
                        true,
                      )}
                    </div>
                    {edit.overnight && <NightDates edit={edit} />}
                    {field("reason", "Reason for change")}
                  </>
                )}
                {kind === "employee" && (
                  <>
                    {field("name", "Full name", "text", edit.name)}
                    <div className="grid grid-cols-2 gap-3">
                      <label>
                        Employee ID
                        <Input
                          required
                          name="id"
                          readOnly={!!edit.id}
                          defaultValue={edit.id}
                          maxLength={32}
                          pattern={"[A-Za-z0-9_\\x2d]+"}
                          title="Letters, digits, underscore or hyphen"
                        />
                      </label>
                      {edit.id ? (
                        <label>
                          Start date
                          <Input readOnly value={pretty(edit.joined)} />
                        </label>
                      ) : (
                        field("joined", "Start date", "date", dateKey())
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {choose(
                        "department",
                        "Department",
                        db.departments,
                        edit.department || "General",
                      )}
                      {choose(
                        "shift",
                        "Shift",
                        db.shifts,
                        edit.shift || "Standard",
                      )}
                    </div>
                    {field(
                      "phone",
                      "WhatsApp number with country code (optional)",
                      "tel",
                      edit.phone,
                      true,
                    )}
                    <p className="text-xs">
                      Manage departments and shifts in Schedule.
                    </p>
                  </>
                )}
                {kind === "message" && (
                  <MessageDraft
                    key={edit.id + (edit.reminder?.day ?? "")}
                    person={edit}
                    reminder={edit.reminder}
                    generate={generateReminder}
                    copy={(text) => invoke("copyDraft", { text })}
                    onExpired={clear}
                  />
                )}
                {kind === "shift" && (
                  <>
                    <label>
                      Shift name
                      <Input
                        required
                        name="name"
                        readOnly={!!edit.name}
                        defaultValue={edit.name}
                      />
                    </label>
                    <ShiftTimes edit={edit} />
                    <fieldset>
                      <legend className="font-semibold mb-3">
                        Weekly days off
                      </legend>
                      <div className="flex justify-between">
                        {weekdays.map((n, i) => (
                          <label className="items-center gap-2" key={n}>
                            <input
                              type="checkbox"
                              className="size-5 accent-teal-700"
                              name="off"
                              value={i}
                              defaultChecked={(edit.off ?? "0").includes(
                                String(i),
                              )}
                            />
                            {n}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </>
                )}
                {kind === "holiday" && (
                  <>
                    {field("name", "Holiday name")}
                    {field("day", "Date", "date")}
                  </>
                )}
                {kind === "department" && field("name", "Department name")}
                {kind === "password" && (
                  <>
                    {field("current", "Current password", "password")}
                    {field(
                      "password",
                      "New password · 12 characters or more",
                      "password",
                    )}
                    {field("confirm", "Repeat new password", "password")}
                  </>
                )}
                {notification && (
                  <p
                    role="alert"
                    className="text-amber-700 dark:text-amber-300"
                  >
                    {notification}
                  </p>
                )}
                <footer className="flex justify-end gap-2 border-t pt-4 mt-2">
                  <Button type="button" variant="ghost" onClick={close}>
                    Cancel
                  </Button>
                  <Button
                    disabled={busy || (kind === "message" && !edit.phone)}
                  >
                    {kind === "manual"
                      ? "Confirm " +
                        punchLabel(edit.direction)
                          .toLowerCase()
                          .replace("check ", "check-")
                      : kind === "message"
                        ? "Open WhatsApp"
                        : kind === "password"
                          ? "Save and lock"
                          : kind === "correct"
                            ? "Save correction"
                            : kind === "cancelLeave"
                              ? "Confirm cancellation"
                              : edit.id || edit.name
                                ? "Save changes"
                                : title[kind]}
                  </Button>
                </footer>
              </form>
            </Dialog>
          )}
        </>
      )}
      {notification && !kind && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-slate-800 text-white px-6 py-4 rounded-xl shadow-xl z-10"
        >
          {notification}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
