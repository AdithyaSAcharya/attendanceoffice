import { useState } from "react";
import { Card, Button, Input } from "./components/ui";
import { currency, toPaise } from "./SalaryPlanForm";
import type { NetOverride, PayrollEmployee } from "../shared/payroll";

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
  if (!calculation) return null;
  const adjusted = calculation.lines.find(
    (line) => line.basis === "Final net salary override",
  );
  const automatic =
    calculation.net -
    (adjusted
      ? adjusted.kind === "earning"
        ? adjusted.amount
        : -adjusted.amount
      : 0);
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
          Set the exact payable amount before approval. The difference is shown
          as a separate earning or deduction in the payslip.
        </p>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <span>
          Calculated net <strong className="ml-1">{currency(automatic)}</strong>
        </span>
        {employee.netOverride && (
          <span>
            Saved override{" "}
            <strong className="ml-1">
              {currency(employee.netOverride.net)}
            </strong>
          </span>
        )}
      </div>
      <form
        className="grid grid-cols-1 md:grid-cols-[1fr_1.6fr_auto] items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && valid)
            void save({ id: employee.id, month, net, reason: reason.trim() });
        }}
      >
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
