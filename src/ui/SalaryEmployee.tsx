import { useState } from "react";
import { Eye } from "lucide-react";
import { FinalPayOverride, type NetOverrideInput } from "./FinalPayOverride";
import { DailySalaryBreakdown } from "./DailySalaryBreakdown";
import { PayrollPayment } from "./PayrollPayment";
import { currency, toPaise } from "./SalaryPlanForm";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import {
  componentBases,
  unpaidWorkingDays,
  type Adjustment,
  type PayrollEmployee,
  type PaymentInput,
  type SalaryAssignment,
  type SalaryPlan,
} from "../shared/payroll";

export function SalaryEmployee({
  employee,
  plans,
  month,
  busy,
  locked,
  onSlip,
  recordPayment,
  clearPayment,
  assign,
  adjust,
  netOverride,
}: {
  employee: PayrollEmployee;
  plans: SalaryPlan[];
  month: string;
  busy: boolean;
  locked: boolean;
  onSlip: () => void;
  recordPayment: (value: PaymentInput) => Promise<boolean>;
  clearPayment: (reason: string) => Promise<boolean>;
  assign: (value: SalaryAssignment) => Promise<boolean>;
  adjust: (value: Adjustment) => Promise<boolean>;
  netOverride: (value: NetOverrideInput) => Promise<boolean>;
}) {
  const [grade, setGrade] = useState(employee.assignment?.grade ?? "");
  const [override, setOverride] = useState(
    employee.assignment?.rate != null
      ? String(employee.assignment.rate / 100)
      : "",
  );
  const [earning, setEarning] = useState(
    String((employee.adjustment?.earning ?? 0) / 100),
  );
  const [deduction, setDeduction] = useState(
    String((employee.adjustment?.deduction ?? 0) / 100),
  );
  const [reason, setReason] = useState(employee.adjustment?.reason ?? "");
  const f = employee.facts;
  const calc = employee.calculation;
  const plan = plans.find((item) => item.grade === grade);
  const metrics = [
    ["Working days in month", f.workingDays],
    ["Payable working days", f.payableDays],
    ["Payable calendar days", f.payableCalendarDays],
    ["Completed work hours", (f.workedMinutes / 60).toFixed(2)],
    ["Late arrivals", f.lateDays],
    ["Late minutes", f.lateMinutes],
    ["Absent days", f.absentDays],
    ["Half days", f.halfDays],
    ["Short-hours days", f.shortDays],
    ["Unpaid working-day equivalents", unpaidWorkingDays(f)],
    ["Early departure minutes", f.earlyMinutes],
    ["Excess break minutes", f.excessBreakMinutes],
    ["Unpaid leave days", f.unpaidLeaveDays],
    ["Paid leave days", f.paidLeaveDays],
    ["Overtime hours", (f.overtimeMinutes / 60).toFixed(2)],
    ["Attendance days needing review", f.incompleteDays],
    ["Pending / in-progress shifts", f.pendingDays],
  ];
  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <header className="items-center justify-between">
          <div>
            <h2>
              {employee.name} · {employee.id}
            </h2>
            <p>{employee.firm || "Firm not recorded"}</p>
            <p>
              {employee.assignment
                ? "Assigned to " +
                  employee.assignment.grade +
                  " since " +
                  employee.assignment.effective
                : "No salary grade assigned"}
            </p>
          </div>
          {calc && (
            <Button variant="outline" disabled={busy} onClick={onSlip}>
              <Eye size={16} /> Preview salary slip
            </Button>
          )}
        </header>
        {locked ? (
          <p className="font-medium text-teal-700 dark:text-teal-300">
            Approved and locked salary · {employee.assignment?.grade}
          </p>
        ) : (
          <>
            <form
              className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end"
              onSubmit={(event) => {
                event.preventDefault();
                if (busy) return;
                void assign({
                  id: employee.id,
                  effective: month,
                  grade,
                  rate: override === "" ? null : toPaise(override),
                });
              }}
            >
              <label>
                Salary grade
                <NativeSelect
                  required
                  className="w-full"
                  aria-label="Salary grade"
                  value={grade}
                  onChange={(event) => {
                    const selected = event.target.value;
                    setGrade(selected);
                    setOverride(
                      selected === employee.assignment?.grade &&
                        employee.assignment.rate != null
                        ? String(employee.assignment.rate / 100)
                        : "",
                    );
                  }}
                >
                  <option value="">Choose grade</option>
                  {plans.map((item) => (
                    <option key={item.grade} value={item.grade}>
                      {item.grade}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label>
                Individual rate override (₹)
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={override}
                  placeholder={
                    plan
                      ? currency(plan.rate) + " grade rate"
                      : "Use grade rate"
                  }
                  onChange={(event) => setOverride(event.target.value)}
                />
              </label>
              <Button type="submit" disabled={busy || !grade}>
                Save assignment
              </Button>
            </form>
            <p className="text-xs">
              Leave the override empty to use the grade’s rate. Assignment
              changes take effect from {month}.
            </p>
          </>
        )}
      </Card>
      {calc && (
        <>
          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ["Gross earnings", calc.gross],
                ["Total deductions", calc.deductions],
                ["Net salary", calc.net],
              ] as const
            ).map(([label, amount]) => (
              <Card
                key={label}
                className={label === "Net salary" ? "border-teal-500" : ""}
              >
                <p>{label}</p>
                <div className="text-xl font-semibold mt-1">
                  {currency(amount)}
                </div>
              </Card>
            ))}
          </div>
          {!locked && (
            <FinalPayOverride
              employee={employee}
              month={month}
              busy={busy}
              save={netOverride}
            />
          )}
          {locked && (
            <PayrollPayment
              employee={employee}
              month={month}
              busy={busy}
              record={recordPayment}
              clear={clearPayment}
            />
          )}
          {(f.incompleteDays > 0 || calc.net < 0) && (
            <Card
              className="border-amber-300 text-amber-800 dark:text-amber-200"
              role="status"
            >
              {f.incompleteDays > 0 && (
                <div>
                  {f.incompleteDays} attendance days still need review. Payable
                  days and hours may change.
                </div>
              )}
              {calc.net < 0 && (
                <div>
                  Deductions exceed gross earnings. Review the pay rules and
                  adjustment before payment.
                </div>
              )}
            </Card>
          )}
          <DailySalaryBreakdown employee={employee} locked={locked} />
          <Card className="space-y-3">
            <h2>Attendance inputs</h2>
            <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {metrics.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className="font-semibold mt-1">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs">
              Full completed shifts count as 1 day, half shifts as 0.5, and
              approved paid leave as 1. Short shifts, absence, unpaid leave and
              unresolved shifts contribute 0 working days. Calendar pay also
              credits scheduled days off in employment. Hourly pay uses
              completed work time after breaks.
            </p>
          </Card>
          <Card className="space-y-4">
            <h2>Salary breakdown</h2>
            <table className="w-full">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Calculation</th>
                  <th>Quantity</th>
                  <th>Rate</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {calc.lines.map((line, index) => (
                  <tr key={index}>
                    <td>
                      {line.name}
                      <div className="text-xs text-slate-500">
                        {line.waivedAmount
                          ? "Waived deduction"
                          : line.kind === "earning"
                            ? "Earning"
                            : "Deduction"}
                      </div>
                    </td>
                    <td>{line.basis}</td>
                    <td>
                      {line.basis === componentBases.percent
                        ? currency(line.quantity * 100)
                        : Number(line.quantity.toFixed(3))}
                    </td>
                    <td>
                      {line.basis === componentBases.percent
                        ? line.rate / 100 + "%"
                        : currency(line.rate)}
                    </td>
                    <td
                      className={
                        line.kind === "deduction" && !line.waivedAmount
                          ? "text-red-600"
                          : ""
                      }
                    >
                      {line.kind === "deduction" && !line.waivedAmount
                        ? "−"
                        : ""}
                      {currency(line.amount)}
                      {!!line.waivedAmount && (
                        <p className="text-xs">
                          {currency(line.waivedAmount)} waived
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!locked && (
              <form
                className="border-t pt-3 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (busy) return;
                  void adjust({
                    id: employee.id,
                    month,
                    earning: toPaise(earning),
                    deduction: toPaise(deduction),
                    reason,
                  });
                }}
              >
                <div>
                  <h3 className="font-semibold">
                    Individual monthly adjustment
                  </h3>
                  <p>
                    Add a one-time bonus, reimbursement, or deduction for this
                    employee.
                  </p>
                </div>
                <div className="grid grid-cols-[1fr_1fr_1.5fr_auto] gap-2 items-end">
                  <label>
                    Extra earning (₹)
                    <Input
                      required
                      type="number"
                      step="0.01"
                      min="0"
                      value={earning}
                      onChange={(event) => setEarning(event.target.value)}
                    />
                  </label>
                  <label>
                    Extra deduction (₹)
                    <Input
                      required
                      type="number"
                      step="0.01"
                      min="0"
                      value={deduction}
                      onChange={(event) => setDeduction(event.target.value)}
                    />
                  </label>
                  <label>
                    Reason
                    <Input
                      required={Number(earning) > 0 || Number(deduction) > 0}
                      maxLength={80}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </label>
                  <Button disabled={busy} type="submit">
                    Save adjustment
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
