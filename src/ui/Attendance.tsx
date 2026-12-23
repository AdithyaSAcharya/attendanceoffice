import { Register } from "./Office";
import { TimeBalanceStats } from "./TimeBalanceStats";
import React, { useState } from "react";
import {
  Users,
  LogIn,
  LogOut,
  Clock,
  Search,
  FileSpreadsheet,
  Download,
  Plus,
  ListFilter,
} from "lucide-react";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import { dateKey, days } from "../shared/domain";
export const duration = (n: number) =>
  Math.floor(n / 60) + "h " + String(n % 60).padStart(2, "0") + "m";
export const pretty = (s: string) =>
  new Date(s + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const ATTENDANCE_LABELS: Record<string, string> = {
  Half: "Half day",
  Short: "Short hours",
  Lunch: "At lunch",
  Leave: "On leave",
  Open: "On site",
  Complete: "Checked out",
  Pending: "Not in yet",
  Off: "Day off",
  Absent: "Absent",
};
export function attendanceLabel(
  row: { status: string; late?: number; early?: number },
  today = false,
) {
  if (row.status !== "Complete")
    return ATTENDANCE_LABELS[row.status] ?? row.status;
  const flags = [row.late ? "LA" : "", row.early ? "EL" : ""].filter(Boolean);
  return flags.length
    ? "Present · " + flags.join(" · ")
    : today
      ? "Checked out"
      : "Present";
}
export function Person({ x }: any) {
  return (
    <div className="person-cell flex gap-3 items-center">
      <span className="avatar">
        {x.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w: string) => w[0])
          .join("")
          .toUpperCase()}
      </span>
      <div>
        <strong className="font-medium">{x.name}</strong>
        <p className="employee-meta text-xs mt-0.5">
          {x.id} · {x.department}
        </p>
      </div>
    </div>
  );
}
export function Find({ q, set }: any) {
  return (
    <div className="relative">
      <Search size={16} className="absolute left-3 top-3 text-slate-500" />
      <Input
        type="search"
        aria-label="Find employee"
        className="pl-9 w-64"
        value={q}
        onChange={(e) => set(e.target.value)}
        placeholder="Name, ID or department"
      />
    </div>
  );
}
export function Attendance({
  db,
  rows,
  filter,
  action,
  open,
  report,
  busy,
}: any) {
  const [q, Q] = useState(""),
    [state, S] = useState("All");
  const data: any[] = report ? rows : db.today;
  const total = (key: string) => data.reduce((v, x) => v + x[key], 0);
  const count = (status: string) =>
    data.filter((x) => x.status === status).length;
  const visible = data.filter(
    (x) =>
      (state === "All" ||
        state === x.status ||
        (state === "Complete" && x.departure) ||
        (state === "Holiday" && x.holiday && x.arrival) ||
        (state === "Late" && x.late > 0) ||
        (state === "Early" && x.early > 0)) &&
      [x.name, x.department, x.id]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const cards: [string, number | string, typeof Users, string, string][] =
    report
      ? [
          [
            "Days attended",
            data.filter((x) => x.arrival).length,
            Users,
            "teal",
            "",
          ],
          ["Worked", duration(total("worked")), Clock, "blue", ""],
          ["Overtime", duration(total("overtime")), LogOut, "violet", ""],
          ["Days absent", count("Absent"), LogIn, "amber", ""],
        ]
      : [
          ["On site", count("Open"), LogIn, "teal", "Open"],
          ["Not in yet", count("Pending"), Clock, "amber", "Pending"],
          [
            "Checked out",
            count("Complete") + count("Half") + count("Short"),
            LogOut,
            "blue",
            "Complete",
          ],
          [
            "Late arrivals",
            data.filter((x) => x.late > 0).length,
            Users,
            "violet",
            "Late",
          ],
        ];
  const change = (key: string, value: string) => {
    let next = { ...filter, [key]: value };
    if (!value) delete next[key];
    action("report", next);
  };
  const span = days(filter.day, filter.period);
  return (
    <>
      {!report && db.missing?.length > 0 && (
        <details className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          <summary className="cursor-pointer font-semibold">
            Missing check-outs · {db.missing.length} to review
          </summary>
          <p className="text-xs mt-2">
            Review previous work dates. Enter the actual departure time when
            known.
          </p>
          {db.missing.map((r: any) => (
            <div
              key={r.id + r.date}
              className="flex items-center justify-between border-t mt-2 pt-2"
            >
              <span>
                {r.name} · {r.id} · {pretty(r.date)} · In {r.arrival}
                {r.overnight ? " · Night shift" : ""}
              </span>
              <Button
                variant="outline"
                className="text-slate-800 dark:text-white"
                onClick={() => open("correct", r)}
              >
                Review
              </Button>
            </div>
          ))}
        </details>
      )}
      {report && (
        <Card>
          <div className="flex gap-3 flex-wrap items-end">
            <label>
              Report
              <NativeSelect
                disabled={busy}
                value={filter.period}
                onChange={(e) => change("period", e.target.value)}
              >
                {["Daily", "Weekly", "Monthly"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </NativeSelect>
            </label>
            <label>
              {filter.period === "Daily"
                ? "Date"
                : "Choose a date in the period"}
              <Input
                required
                type="date"
                max={dateKey()}
                value={filter.day}
                onChange={(e) =>
                  e.target.validity.valid && change("day", e.target.value)
                }
              />
            </label>
            <label>
              Department
              <NativeSelect
                disabled={busy}
                value={filter.department || ""}
                onChange={(e) => change("department", e.target.value)}
              >
                <option value="">All departments</option>
                {db.departments.map((d: any) => (
                  <option key={d.name}>{d.name}</option>
                ))}
              </NativeSelect>
            </label>
            <label>
              Employee
              <NativeSelect
                disabled={busy}
                value={filter.employee || ""}
                onChange={(e) => change("employee", e.target.value)}
              >
                <option value="">All employees</option>
                {db.people.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.id}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <Button
              variant="ghost"
              onClick={() =>
                action("report", { period: "Daily", day: dateKey() })
              }
            >
              Reset
            </Button>
          </div>
        </Card>
      )}
      <div className="attendance-metrics">
        {cards.map(([title, value, Icon, tone, key]) => (
          <button
            key={title}
            disabled={report}
            aria-pressed={!report && state === key}
            className="stat"
            onClick={() => S(state === key ? "All" : key)}
          >
            <span className={"metric " + tone}>
              <Icon size={20} />
            </span>
            <span className="stat-label">{title}</span>
            <strong className="stat-value">{value}</strong>
          </button>
        ))}
      </div>
      {report && data.length > 0 && <TimeBalanceStats rows={data} />}
      {report && filter.period === "Monthly" && data.length > 0 && (
        <Register rows={data} day={filter.day} />
      )}
      <Card className="p-0">
        <div className="table-toolbar">
          <div className="mr-auto">
            <h2 className="mb-0">
              {report
                ? pretty(span[0]) +
                  (span.length > 1
                    ? " – " +
                      pretty(
                        span.at(-1)! > dateKey() ? dateKey() : span.at(-1)!,
                      )
                    : "")
                : "Attendance"}{" "}
              <span className="text-xs font-medium text-slate-500 ml-1">
                {visible.length} {report ? "records" : "shown"}
              </span>
            </h2>
            {report && (
              <p className="text-xs">
                Breaks · {total("breakMinutes")} min · Excess ·{" "}
                {total("excessMinutes")} min. Excel includes employee totals.
              </p>
            )}
          </div>
          {report ? (
            <>
              {["xlsx", "csv"].map((k) => (
                <Button
                  variant={k === "csv" ? "outline" : "default"}
                  disabled={busy || !data.length}
                  key={k}
                  onClick={() => action(k, filter)}
                >
                  {k === "xlsx" ? (
                    <FileSpreadsheet size={16} />
                  ) : (
                    <Download size={16} />
                  )}
                  {k === "xlsx" ? "Excel" : "CSV"}
                </Button>
              ))}
            </>
          ) : (
            <>
              <Find q={q} set={Q} />
              <NativeSelect
                aria-label="Status"
                value={state}
                onChange={(e) => S(e.target.value)}
              >
                <option value="All">All statuses</option>
                {Object.entries(ATTENDANCE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
                <option value="Holiday">Worked on holiday</option>
                <option value="Late">Late arrivals</option>
                <option value="Early">Early leaves</option>
              </NativeSelect>
            </>
          )}
        </div>
        {visible.length ? (
          <div className="overflow-auto max-h-[70vh]">
            <table className="w-full">
              <thead className="sticky top-0">
                <tr>
                  {(report
                    ? [
                        "Date",
                        "Employee",
                        "Status",
                        "In",
                        "Out",
                        "Worked",
                        "Breaks",
                        "Excess",
                        "Late",
                        "Early",
                        "Overtime",
                        "Undertime",
                        "Source",
                        "",
                      ]
                    : ["Employee", "Status", "In", "Out", "Worked", "Action"]
                  ).map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((x) => {
                  const active = db.people.some(
                    (e: any) => e.active && e.id === x.id,
                  );
                  const direction = x.arrival ? "Out" : "In";
                  return (
                    <tr key={x.date + x.id}>
                      {report && <td>{pretty(x.date)}</td>}
                      <td>
                        <Person x={x} />
                        {x.shiftStart && (
                          <p className="text-xs mt-1">
                            {!report && x.date !== dateKey()
                              ? pretty(x.date) + " · "
                              : ""}
                            {x.shiftStart} – {x.shiftEnd}
                            {x.overnight ? " · next day" : ""}
                          </p>
                        )}
                      </td>
                      <td>
                        <span className={"pill " + x.status}>
                          {attendanceLabel(x, !report)}
                        </span>
                        {x.holiday && (
                          <p className="text-xs mt-1 text-teal-700 dark:text-teal-300">
                            {x.arrival ? "Holiday work" : "Holiday"} ·{" "}
                            {x.holiday}
                          </p>
                        )}
                      </td>
                      <td>
                        {x.arrival || "—"}
                        {x.inDate && x.inDate !== x.date && (
                          <p className="text-xs">{pretty(x.inDate)}</p>
                        )}
                        {!report && x.late > 0 && (
                          <p className="text-amber-600 text-xs">
                            {x.late}m late
                          </p>
                        )}
                      </td>
                      <td>
                        {x.departure || "—"}
                        {x.outDate && x.outDate !== x.date && (
                          <p className="text-xs">{pretty(x.outDate)}</p>
                        )}
                        {!report && x.early > 0 && (
                          <p className="text-amber-700 text-xs">
                            {x.early}m early
                          </p>
                        )}
                      </td>
                      <td>
                        {x.departure ? duration(x.worked) : "—"}
                        {x.breakCount > 0 && (
                          <details className="text-xs mt-1">
                            <summary className="cursor-pointer">
                              {x.breakCount}{" "}
                              {x.breakCount === 1 ? "break" : "breaks"} ·{" "}
                              {x.breakMinutes}m
                              {x.status === "Lunch" ? " + open" : ""}
                            </summary>
                            {x.breaks.map((b: any) => (
                              <p key={b.seq}>
                                {b.started.slice(11)} –{" "}
                                {b.finished?.slice(11) || "Open"}
                              </p>
                            ))}
                          </details>
                        )}
                        {x.excessMinutes > 0 && (
                          <p className="text-amber-700 dark:text-amber-300 text-xs">
                            {x.excessMinutes}m over allowance
                          </p>
                        )}
                      </td>
                      {report && (
                        <>
                          <td>{x.breakMinutes}m</td>
                          <td>{x.excessMinutes}m</td>
                          <td>{x.late}m</td>
                          <td>{x.early}m</td>
                          <td>{x.overtime}m</td>
                          <td>{x.undertime}m</td>
                          <td>{x.source}</td>
                        </>
                      )}
                      <td>
                        {!report &&
                          active &&
                          ["Open", "Lunch"].includes(x.status) && (
                            <Button
                              className="h-8 px-2 text-xs mr-1"
                              variant="outline"
                              onClick={() =>
                                open("manual", {
                                  ...x,
                                  direction:
                                    x.status === "Lunch"
                                      ? "Lunch in"
                                      : "Lunch out",
                                })
                              }
                            >
                              {x.status === "Lunch" ? "Lunch in" : "Lunch out"}
                            </Button>
                          )}
                        {!report &&
                          active &&
                          !x.departure &&
                          x.status !== "Lunch" &&
                          x.status !== "Leave" && (
                            <Button
                              className="h-8 px-3 mr-1 text-xs"
                              variant="outline"
                              onClick={() =>
                                open("manual", { ...x, direction })
                              }
                            >
                              Check {direction.toLowerCase()}
                            </Button>
                          )}
                        {x.arrival && (
                          <Button
                            variant="ghost"
                            className="h-8 px-2 text-xs"
                            onClick={() => open("lunch", x)}
                          >
                            Breaks
                          </Button>
                        )}
                        {x.status !== "Leave" && (
                          <Button
                            variant="ghost"
                            className="h-8 px-2 text-xs"
                            aria-label={"Correct " + x.name}
                            onClick={() => open("correct", x)}
                          >
                            Edit
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center border-t">
            <h2>
              {db.people.length
                ? "No matching records"
                : "Add your first employee"}
            </h2>
            {!db.people.length ? (
              <Button onClick={() => open("employee")}>
                <Plus size={16} />
                Add employee
              </Button>
            ) : report ? (
              <p>Try another date or reset the filters.</p>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  Q("");
                  S("All");
                }}
              >
                <ListFilter size={16} />
                Clear filters
              </Button>
            )}
          </div>
        )}
      </Card>
    </>
  );
}
