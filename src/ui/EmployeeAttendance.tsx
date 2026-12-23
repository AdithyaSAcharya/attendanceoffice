import { attendanceLabel, duration, pretty } from "./Attendance";
import { TimeBalanceStats } from "./TimeBalanceStats";
import { Card } from "./components/ui";
import type { AttendanceDay } from "./employeeData";

function PunchTime({
  time,
  actual,
  day,
}: {
  time: string;
  actual: string;
  day: string;
}) {
  return (
    <>
      {time || "—"}
      {time && actual && actual !== day && (
        <p className="text-xs">{pretty(actual)}</p>
      )}
    </>
  );
}

export function EmployeeAttendance({ rows }: { rows: AttendanceDay[] }) {
  const stats = rows.reduce(
    (total, row) => ({
      attended: total.attended + Number(!!row.arrival),
      open: total.open + Number(!!row.arrival && !row.departure),
      net: total.net + (row.departure ? row.worked : 0),
      late: total.late + Number(row.late > 0),
      overtime: total.overtime + row.overtime,
    }),
    { attended: 0, open: 0, net: 0, late: 0, overtime: 0 },
  );
  if (!rows.length)
    return (
      <Card>
        <p>No attendance dates for this month.</p>
      </Card>
    );
  return (
    <>
      <dl className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
        {[
          ["Days attended", stats.attended],
          ["Open shifts", stats.open],
          ["Late arrivals", stats.late],
          ["Net work", duration(stats.net)],
          ["Overtime", duration(stats.overtime)],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-xl border bg-white dark:bg-slate-900 p-3"
          >
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              {label}
            </dt>
            <dd className="mt-1 font-semibold text-lg">{value}</dd>
          </div>
        ))}
      </dl>
      <TimeBalanceStats rows={rows} />
      <Card className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full" aria-label="Daily attendance">
            <thead>
              <tr>
                {[
                  "Date",
                  "Status",
                  "Check in",
                  "Check out",
                  "Breaks",
                  "Net work",
                  "Overtime",
                  "Undertime",
                ].map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows
                .slice()
                .reverse()
                .map((row) => (
                  <tr key={row.date} data-date={row.date}>
                    <td>{pretty(row.date)}</td>
                    <td>
                      <span className={"pill " + row.status}>
                        {row.leaveType
                          ? row.leaveType + " leave"
                          : attendanceLabel(row)}
                      </span>
                      {row.holiday && (
                        <p className="mt-1 text-xs">{row.holiday}</p>
                      )}
                    </td>
                    <td>
                      <PunchTime
                        time={row.arrival}
                        actual={row.inDate}
                        day={row.date}
                      />
                      {row.late > 0 && (
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                          {row.late}m late
                        </p>
                      )}
                    </td>
                    <td>
                      <PunchTime
                        time={row.departure}
                        actual={row.outDate}
                        day={row.date}
                      />
                      {row.early > 0 && (
                        <p className="mt-1 text-xs text-amber-700">
                          {row.early}m early
                        </p>
                      )}
                    </td>
                    <td>
                      {row.breaks.length ? (
                        <details>
                          <summary className="cursor-pointer text-teal-800 dark:text-teal-200">
                            {row.breaks.length}{" "}
                            {row.breaks.length === 1 ? "break" : "breaks"} ·{" "}
                            {row.breakMinutes}m
                          </summary>
                          {row.breaks.map((entry) => (
                            <p key={entry.seq} className="mt-1 text-xs">
                              {entry.started.slice(11)} –{" "}
                              {entry.finished?.slice(11) || "Open"}
                            </p>
                          ))}
                        </details>
                      ) : (
                        "—"
                      )}
                      {row.excessMinutes > 0 && (
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                          {row.excessMinutes}m over allowance
                        </p>
                      )}
                    </td>
                    <td>{row.departure ? duration(row.worked) : "—"}</td>
                    <td>{row.departure ? duration(row.overtime) : "—"}</td>
                    <td>{row.departure ? duration(row.undertime) : "—"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
