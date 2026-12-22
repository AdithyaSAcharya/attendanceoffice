import { useState } from "react";
import { dateKey } from "../shared/domain";
import {
  paymentMethods,
  type PaymentInput,
  type PayrollEmployee,
} from "../shared/payroll";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import { currency } from "./SalaryPlanForm";

export function PayrollPayment({
  employee,
  month,
  busy,
  record,
  clear,
}: {
  employee: PayrollEmployee;
  month: string;
  busy: boolean;
  record: (value: PaymentInput) => Promise<boolean>;
  clear: (reason: string) => Promise<boolean>;
}) {
  const existing = employee.payment;
  const [editing, setEditing] = useState(!existing);
  const [reversing, setReversing] = useState(false);
  const [date, setDate] = useState(existing?.paidDate ?? dateKey());
  const [method, setMethod] = useState<PaymentInput["method"]>(
    existing?.method ?? "Bank transfer",
  );
  const [reference, setReference] = useState(existing?.reference ?? "");
  const [reason, setReason] = useState("");
  const net = employee.calculation?.net ?? 0;
  return (
    <Card className="space-y-4">
      <header className="items-center justify-between">
        <div>
          <h2 className="mb-1">Salary payment</h2>
          <p>
            {net === 0
              ? "No amount due"
              : existing
                ? "Paid · " + currency(net)
                : "Unpaid · " + currency(net)}
          </p>
        </div>
        {existing && !editing && !reversing && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setEditing(true)}
            >
              Edit payment
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setReversing(true)}
            >
              Mark unpaid
            </Button>
          </div>
        )}
      </header>
      {existing && (
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-3 border-t pt-3">
          {[
            ["Paid date", existing.paidDate],
            ["Payment method", existing.method],
            ["Reference", existing.reference || "—"],
            ["Recorded by", existing.recordedBy],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="font-medium mt-1 break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {net > 0 && editing && (
        <form
          className="grid grid-cols-1 md:grid-cols-[1fr_1fr_1.3fr_auto] gap-3 items-end"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            if (
              await record({
                id: employee.id,
                month,
                paidDate: date,
                method,
                reference,
              })
            )
              setEditing(false);
          }}
        >
          <label>
            Payment date
            <Input
              type="date"
              required
              max={dateKey()}
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <label>
            Payment method
            <NativeSelect
              className="w-full"
              aria-label="Payment method"
              value={method}
              onChange={(event) =>
                setMethod(event.target.value as PaymentInput["method"])
              }
            >
              {paymentMethods.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </NativeSelect>
          </label>
          <label>
            Payment reference (optional)
            <Input
              maxLength={100}
              value={reference}
              onChange={(event) => setReference(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={busy}>
            {existing ? "Save payment details" : "Record as paid"}
          </Button>
          {existing && (
            <Button
              variant="ghost"
              type="button"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          )}
        </form>
      )}
      {reversing && (
        <form
          className="flex items-end gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            if (await clear(reason)) setReversing(false);
          }}
        >
          <label className="flex-1">
            Reason for marking unpaid
            <Input
              required
              maxLength={80}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => setReversing(false)}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            Confirm unpaid
          </Button>
        </form>
      )}
      {net > 0 && (
        <p className="text-xs">
          Record the full salary payment after it has been completed.
        </p>
      )}
    </Card>
  );
}
