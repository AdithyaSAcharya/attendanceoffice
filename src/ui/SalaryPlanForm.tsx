import { useState } from "react";
import { Plus, X } from "lucide-react";
import {
  componentBases,
  payBases,
  salaryPlanSchema,
  type Component,
  type SalaryPlan,
} from "../shared/payroll";
import { Button, Card, Input, NativeSelect } from "./components/ui";

export const currency = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    paise / 100,
  );
export const toPaise = (value: string) => Math.round(Number(value) * 100);
type RuleInput = Omit<Component, "rate"> & { rate: string };
export function SalaryPlanForm({
  plan,
  month,
  onSave,
  onCancel,
  busy,
}: {
  plan?: SalaryPlan;
  month: string;
  onSave: (plan: SalaryPlan) => Promise<boolean>;
  onCancel: () => void;
  busy: boolean;
}) {
  const [grade, setGrade] = useState(plan?.grade ?? "");
  const [basis, setBasis] = useState<SalaryPlan["basis"]>(
    plan?.basis ?? "working",
  );
  const [rate, setRate] = useState(plan ? String(plan.rate / 100) : "");
  const [rules, setRules] = useState<RuleInput[]>(
    plan?.components.map((item) => ({
      ...item,
      rate: String(item.rate / 100),
    })) ?? [],
  );
  const [error, setError] = useState("");
  function update(index: number, patch: Partial<RuleInput>) {
    setRules((prior) =>
      prior.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }
  return (
    <Card className="space-y-4">
      <header className="items-center justify-between">
        <div>
          <h2>{plan ? "Edit salary grade" : "Create salary grade"}</h2>
          <p>
            Effective from {month}. Changes apply from this month until a later
            version is saved.
          </p>
        </div>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </header>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const parsed = salaryPlanSchema.safeParse({
            grade,
            effective: month,
            basis,
            rate: toPaise(rate),
            components: rules.map((item) => ({
              ...item,
              rate: toPaise(item.rate),
            })),
          });
          if (!parsed.success) {
            setError("Enter a grade name and valid amounts for each rule.");
            return;
          }
          setError("");
          await onSave(parsed.data);
        }}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label>
            Grade or designation
            <Input
              required
              readOnly={!!plan}
              placeholder="e.g. SDE 1"
              value={grade}
              maxLength={80}
              onChange={(event) => setGrade(event.target.value)}
            />
          </label>
          <label>
            Base calculation
            <NativeSelect
              className="w-full"
              aria-label="Base calculation"
              value={basis}
              onChange={(event) =>
                setBasis(event.target.value as SalaryPlan["basis"])
              }
            >
              {Object.entries(payBases).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label>
            {basis === "hourly"
              ? "Hourly rate (₹)"
              : basis === "daily"
                ? "Daily rate (₹)"
                : "Monthly salary (₹)"}
            <Input
              required
              type="number"
              step="0.01"
              min="0"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
            />
          </label>
        </div>
        <div className="rounded-lg border p-3 space-y-3">
          <header className="items-center justify-between">
            <div>
              <h3 className="font-semibold">Earnings and deductions</h3>
              <p>
                Each rule is calculated from its configured amount and
                attendance quantity.
              </p>
            </div>
            <Button
              variant="outline"
              type="button"
              disabled={rules.length >= 30}
              onClick={() =>
                setRules([
                  ...rules,
                  { name: "", kind: "earning", basis: "fixed", rate: "" },
                ])
              }
            >
              <Plus size={15} /> Add rule
            </Button>
          </header>
          {rules.map((item, index) => (
            <div
              key={index}
              className="grid grid-cols-[minmax(95px,1fr)_minmax(85px,.8fr)_minmax(130px,1.3fr)_minmax(80px,.65fr)_auto] gap-2 items-end"
            >
              <label>
                Rule name
                <Input
                  required
                  value={item.name}
                  maxLength={80}
                  placeholder="Allowance"
                  onChange={(event) =>
                    update(index, { name: event.target.value })
                  }
                />
              </label>
              <label>
                Type
                <NativeSelect
                  className="w-full"
                  aria-label={"Rule type " + (index + 1)}
                  value={item.kind}
                  onChange={(event) =>
                    update(index, {
                      kind: event.target.value as Component["kind"],
                    })
                  }
                >
                  <option value="earning">Earning</option>
                  <option value="deduction">Deduction</option>
                </NativeSelect>
              </label>
              <label>
                Calculation
                <NativeSelect
                  className="w-full"
                  aria-label={"Rule calculation " + (index + 1)}
                  value={item.basis}
                  onChange={(event) =>
                    update(index, {
                      basis: event.target.value as Component["basis"],
                    })
                  }
                >
                  {Object.entries(componentBases).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label>
                {item.basis === "percent" ? "Percent" : "Rate (₹)"}
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={item.rate}
                  onChange={(event) =>
                    update(index, { rate: event.target.value })
                  }
                />
              </label>
              <Button
                type="button"
                variant="ghost"
                aria-label={"Remove rule " + (index + 1)}
                onClick={() => setRules(rules.filter((_, i) => i !== index))}
              >
                <X size={16} />
              </Button>
            </div>
          ))}
          {!rules.length && (
            <p className="text-sm">No additional earning or deduction rules.</p>
          )}
        </div>
        {error && (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={busy}>
            Save salary grade
          </Button>
        </div>
      </form>
    </Card>
  );
}
