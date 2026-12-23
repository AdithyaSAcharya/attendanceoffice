import { useState } from "react";
import { Card, Button, Input } from "./components/ui";
import { currency, toPaise } from "./SalaryPlanForm";
import {
  isAttendanceDeduction,
  type NetOverride,
  type PayrollEmployee,
} from "../shared/payroll";

export type NetOverrideInput = Omit<NetOverride, "net"> & {
  net: number | null;
};

export function FinalPayOverride({
  employee,
  month,
  busy,
  save,
}: {
  employee: PayrollEmployee;
  month: string;
  busy: boolean;
  save: (value: NetOverrideInput) => Promise<boolean>;
}) {
  const calculation = employee.calculation;
  const [amount, setAmount] = useState(
    String(
      (employee.netOverride?.net ?? Math.max(0, calculation?.net ?? 0)) / 100,
    ),
  );
  const [reason, setReason] = useState(employee.netOverride?.reason ?? "");
  const [waive, setWaive] = useState(
    !!employee.netOverride?.waiveAttendanceDeductions,
  );
  if (!calculation) return null;
  const attendanceDeductions = calculation.lines.filter(
    (line) => isAttendanceDeduction(line) && (line.waivedAmount || line.amount),
  );
  const attendanceDeductionAmount = attendanceDeductions.reduce(
    (sum, line) => sum + (line.waivedAmount ?? line.amount),
    0,
  );
  const waivedAmount = attendanceDeductions.reduce(
    (sum, line) => sum + (line.waivedAmount ?? 0),
    0,
  );
  const adjusted = calculation.lines.find(
    (line) => line.basis === "Final net salary override",
  );
  const automatic =
    calculation.net -
    (adjusted
      ? adjusted.kind === "earning"
        ? adjusted.amount
        : -adjusted.amount
      : 0) -
    waivedAmount;
  const net = toPaise(amount);
  const valid =
    amount.trim() !== "" &&
    Number.isFinite(net) &&
    net >= 0 &&
    net <= 100_000_000_00 &&
    !!reason.trim();
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="mb-1">Final net salary</h2>
        <p>
          Set the exact salary to be paid. Choose whether to apply attendance
          deductions, then save the amount and reason. The final adjustment is
          shown on the payslip.
        </p>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <span>
          Calculated net <strong className="ml-1">{currency(automatic)}</strong>
        </span>
        {employee.netOverride && (
          <span>
            Saved final amount{" "}
            <strong className="ml-1">
              {currency(employee.netOverride.net)}
            </strong>
          </span>
        )}
      </div>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && valid)
            void save({
              id: employee.id,
              month,
              net,
              reason: reason.trim(),
              waiveAttendanceDeductions: waive,
            });
        }}
      >
        {(attendanceDeductions.length > 0 || waive) && (
          <section
            className="rounded-lg border p-3 space-y-2"
            aria-label="Attendance deductions"
          >
            <div className="flex justify-between flex-wrap gap-2">
              <strong>Attendance deductions</strong>
              <strong>{currency(attendanceDeductionAmount)}</strong>
            </div>
            <ul className="text-xs space-y-1">
              {attendanceDeductions.map((line, index) => (
                <li key={index} className="flex justify-between gap-2">
                  <span>
                    {line.name} · {Number(line.quantity.toFixed(2))} ×{" "}
                    {currency(line.rate)}
                  </span>
                  <span>{currency(line.waivedAmount ?? line.amount)}</span>
                </li>
              ))}
            </ul>
            <label className="flex-row items-center gap-2">
              <input
                type="checkbox"
                checked={waive}
                onChange={(event) => setWaive(event.target.checked)}
              />
              Waive attendance deductions for this month
            </label>
            <p className="text-xs">
              {waive
                ? "These attendance deductions will show as waived and will not reduce the salary."
                : "These attendance deductions are included in the payslip. The final adjustment compensates for them to reach the amount selected."}
            </p>
          </section>
        )}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1.6fr_auto] items-end gap-3">
          <label>
            Final net amount (₹)
            <Input
              required
              type="number"
              min="0"
              max="100000000"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label>
            Override reason
            <Input
              required
              maxLength={80}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for the change"
            />
          </label>
          <Button disabled={busy || !valid}>Save final amount</Button>
        </div>
      </form>
      {employee.netOverride && (
        <Button
          type="button"
          variant="outline"
          disabled={busy || !reason.trim()}
          onClick={() =>
            void save({
              id: employee.id,
              month,
              net: null,
              waiveAttendanceDeductions: false,
              reason: reason.trim(),
            })
          }
        >
          Restore calculated salary
        </Button>
      )}
    </Card>
  );
}
