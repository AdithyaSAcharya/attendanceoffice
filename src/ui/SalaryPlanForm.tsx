import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import {
  componentBases,
  payBases,
  salaryPlanSchema,
  type Component,
  type SalaryPlan,
} from "../shared/payroll";
import { Button, Input, NativeSelect } from "./components/ui";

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
  existingGrades,
  saveError,
}: {
  plan?: SalaryPlan;
  month: string;
  onSave: (plan: SalaryPlan) => Promise<boolean>;
  onCancel: () => void;
  busy: boolean;
  existingGrades: string[];
  saveError: string;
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
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  function update(index: number, patch: Partial<RuleInput>) {
    setRules((prior) =>
      prior.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="salary-grade-editor-title"
      className="m-auto w-[92vw] max-w-4xl max-h-[90vh] rounded-xl border bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50 dark:bg-slate-900 dark:text-slate-100"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <div className="flex max-h-[90vh] flex-col">
        <header className="shrink-0 items-start justify-between border-b px-6 py-4">
          <div>
            <h2 id="salary-grade-editor-title" className="mb-1">
              {plan ? "Edit salary grade" : "Create salary grade"}
            </h2>
            <p>
              Effective from {month}. Changes apply from this month until a
              later version is saved.
            </p>
          </div>
          <Button
            variant="ghost"
            aria-label="Close grade editor"
            disabled={busy}
            onClick={onCancel}
          >
            <X size={18} />
          </Button>
        </header>
        <form
          className="flex min-h-0 flex-col flex-nowrap items-stretch gap-0"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy) return;
            if (
              !plan &&
              existingGrades.some(
                (name) => name.toLowerCase() === grade.trim().toLowerCase(),
              )
            ) {
              setError(
                "This grade already exists. Use Edit to update its salary rules.",
              );
              return;
            }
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
          <fieldset
            disabled={busy}
            className="min-h-0 flex-1 overflow-y-auto space-y-4 px-6 py-5"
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
                {plan && (
                  <span className="font-normal text-slate-500">
                    Existing grade name
                  </span>
                )}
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
                {basis === "monthly" ? (
                  <span className="font-normal text-slate-500">
                    Full base pay for any employed days in the selected month.
                  </span>
                ) : basis === "employment" ? (
                  <span className="font-normal text-slate-500">
                    Prorates for joining or leaving mid-month. Attendance
                    deductions are configured separately.
                  </span>
                ) : basis === "hourly" ? (
                  <span className="font-normal text-slate-500">
                    All completed work hours, including overtime hours.
                  </span>
                ) : (
                  <span className="font-normal text-slate-500">
                    Base pay already reflects payable attendance and leave.
                  </span>
                )}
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
                    onClick={() =>
                      setRules(rules.filter((_, i) => i !== index))
                    }
                  >
                    <X size={16} />
                  </Button>
                </div>
              ))}
              {!rules.length && (
                <p className="text-sm">
                  No additional earning or deduction rules.
                </p>
              )}
            </div>
          </fieldset>
          <footer className="shrink-0 border-t px-6 py-4 space-y-3">
            {(error || saveError) && (
              <p role="alert" className="text-red-600">
                {error || saveError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={onCancel}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save salary grade"}
              </Button>
            </div>
          </footer>
        </form>
      </div>
    </dialog>
  );
}
