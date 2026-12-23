import { ATTENDANCE_LABELS, pretty } from "./Attendance";
import { codes } from "../shared/domain";
import { Card } from "./components/ui";
import { currency } from "./SalaryPlanForm";
import {
  allocationTotals,
  type PayAllocation,
  type PayrollEmployee,
} from "../shared/payroll";

function AllocationCell({
  allocation,
  kind,
}: {
  allocation: PayAllocation;
  kind: "earning" | "deduction";
}) {
  const items = allocation.items.filter((item) => item.kind === kind);
  if (!items.length) return <span className="text-slate-500">—</span>;
  return (
    <ul className="space-y-1.5 whitespace-normal min-w-32 max-w-56">
      {items.map((item, index) => (
        <li key={index} className="flex flex-wrap gap-x-1.5 items-baseline">
          <span
            className={
              (kind === "earning" ? "text-teal-700" : "text-red-600") +
              " font-medium tabular-nums whitespace-nowrap"
            }
          >
            {kind === "earning" ? "+" : "−"}
            {currency(item.amount)}
          </span>
          <span className="text-xs text-slate-500">{item.name}</span>
        </li>
      ))}
    </ul>
  );
}

export function DailySalaryBreakdown({
  employee,
  locked,
}: {
  employee: PayrollEmployee;
  locked: boolean;
}) {
  const daily = employee.dailyBreakdown;
  const calculation = employee.calculation;
  if (!calculation) return null;
  return (
    <Card className="space-y-3" aria-label="Daily salary breakdown">
      <header className="items-start justify-between">
        <div>
          <h2 className="mb-1">Daily salary breakdown</h2>
          <p>See how each date contributes to the monthly salary.</p>
        </div>
        {daily && (
          <span className="pill">
            {employee.dailyBreakdownReconstructed
              ? "Reconstructed"
              : locked
                ? "Approved"
                : "Provisional"}
          </span>
        )}
      </header>
      {!daily ? (
        <p>
          Daily amounts were not captured when this payroll was approved. The
          approved monthly salary is available below.
        </p>
      ) : (
        <>
          {employee.dailyBreakdownReconstructed && (
            <p className="text-xs">
              Reconstructed using current attendance records that match the
              approved monthly totals.
            </p>
          )}
          <p className="text-xs">
            Fixed monthly base pay is allocated across calendar days.
            Attendance-based pay and rules follow each date; undated allowances
            and adjustments appear under monthly items. These amounts describe
            earnings within the payroll, with salary payment recorded
            separately.
          </p>
          <div className="overflow-auto max-h-[430px] rounded-lg border">
            <table className="w-full" aria-label="Amounts earned by date">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Base pay</th>
                  <th>Additions</th>
                  <th>Deductions</th>
                  <th>Net earned</th>
                </tr>
              </thead>
              <tbody>
                {[...daily.days].reverse().map((day) => {
                  const { net } = allocationTotals(day);
                  return (
                    <tr key={day.date} data-date={day.date}>
                      <td className="font-medium">{pretty(day.date)}</td>
                      <td>
                        <span
                          className={
                            "pill " +
                            (day.status.endsWith(" leave")
                              ? "Leave"
                              : day.status === "Holiday work" ||
                                  day.status.startsWith("P-")
                                ? "Complete"
                                : day.status === "Holiday"
                                  ? "Off"
                                  : day.status)
                          }
                        >
                          {day.status === "Complete"
                            ? "Present"
                            : (codes[day.status] ??
                              ATTENDANCE_LABELS[day.status] ??
                              day.status)}
                        </span>
                      </td>
                      <td>{currency(day.base)}</td>
                      <td>
                        <AllocationCell allocation={day} kind="earning" />
                      </td>
                      <td>
                        <AllocationCell allocation={day} kind="deduction" />
                      </td>
                      <td
                        className={
                          "font-medium " + (net < 0 ? "text-red-600" : "")
                        }
                      >
                        {currency(net)}
                      </td>
                    </tr>
                  );
                })}
                {(daily.monthly.base > 0 || daily.monthly.items.length > 0) && (
                  <tr className="bg-slate-50 dark:bg-slate-950">
                    <td colSpan={2}>
                      <strong>Monthly items</strong>
                      <p className="text-xs whitespace-normal max-w-48">
                        Undated rules and any remaining fixed base
                      </p>
                    </td>
                    <td>{currency(daily.monthly.base)}</td>
                    <td>
                      <AllocationCell
                        allocation={daily.monthly}
                        kind="earning"
                      />
                    </td>
                    <td>
                      <AllocationCell
                        allocation={daily.monthly}
                        kind="deduction"
                      />
                    </td>
                    <td className="font-medium">
                      {currency(allocationTotals(daily.monthly).net)}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 dark:bg-slate-950 font-semibold">
                  <td colSpan={2}>Payroll total</td>
                  <td>{currency(calculation.lines[0].amount)}</td>
                  <td>
                    {currency(calculation.gross - calculation.lines[0].amount)}
                  </td>
                  <td>{currency(calculation.deductions)}</td>
                  <td>{currency(calculation.net)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {!daily.days.length && (
            <p>No elapsed employment dates in this month.</p>
          )}
        </>
      )}
    </Card>
  );
}
