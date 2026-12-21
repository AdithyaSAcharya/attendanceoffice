import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { dateKey } from "../shared/domain";
import {
  payBases,
  type Adjustment,
  type PayrollReview,
  type SalaryAssignment,
  type SalaryPlan,
} from "../shared/payroll";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import { SalaryPlanForm, currency } from "./SalaryPlanForm";
import { SalaryEmployee } from "./SalaryEmployee";

export type PayrollAPI = {
  load: (month: string) => Promise<PayrollReview>;
  plan: (plan: SalaryPlan) => Promise<unknown>;
  assign: (value: SalaryAssignment) => Promise<unknown>;
  adjust: (value: Adjustment) => Promise<unknown>;
};
export function Payroll({
  api,
  initialEmployee,
  onExpired,
  onSaved,
  revision,
}: {
  api: PayrollAPI;
  initialEmployee: string;
  onExpired: () => void;
  onSaved: () => Promise<boolean>;
  revision: unknown;
}) {
  const [month, setMonth] = useState(dateKey().slice(0, 7));
  const [employeeId, selectEmployee] = useState(initialEmployee);
  const [edit, setEdit] = useState<string | null>(null);
  const [result, setResult] = useState<{
    month: string;
    data: PayrollReview;
  }>();
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  function handleError(problem: unknown) {
    const message =
      problem instanceof Error
        ? problem.message
        : "Payroll could not be loaded.";
    if (message === "Sign in again") onExpired();
    else setError(message);
  }
  useEffect(() => {
    let active = true;
    setError("");
    api.load(month).then(
      (data) => {
        if (active) setResult({ month, data });
      },
      (problem: unknown) => {
        if (active) handleError(problem);
      },
    );
    return () => {
      active = false;
    };
  }, [api, month, revision, attempt, onExpired]);
  async function save(operation: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await operation();
      const data = await api.load(month);
      setResult({ month, data });
      setFeedback("Saved. Payroll recalculated.");
      await onSaved();
      return true;
    } catch (problem) {
      handleError(problem);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const data = result?.month === month ? result.data : undefined;
  function openEditor(grade: string) {
    setError("");
    setFeedback("");
    setEdit(grade);
  }
  const employee = data?.employees.find((item) => item.id === employeeId);
  const assigned =
    data?.employees.filter(
      (item) => !!item.calculation && (item.facts.activeDays || item.active),
    ) ?? [];
  const total = assigned.reduce(
    (sum, item) => sum + (item.calculation?.net ?? 0),
    0,
  );
  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <header className="items-center justify-between">
          <div>
            <h2>Monthly payroll</h2>
            <p>
              {month >= dateKey().slice(0, 7)
                ? "Provisional • current attendance through today"
                : "Historical attendance calculation"}
            </p>
          </div>
          <label>
            Payroll month
            <Input
              type="month"
              min="2000-01"
              max="2099-12"
              disabled={busy}
              value={month}
              onChange={(event) => {
                if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(event.target.value))
                  return;
                setMonth(event.target.value);
                setEdit(null);
                setFeedback("");
              }}
            />
          </label>
        </header>
        {data && (
          <div className="flex flex-wrap gap-6">
            <span>
              <strong>{data.plans.length}</strong> salary grades
            </span>
            <span>
              <strong>{assigned.length}</strong> employees with payroll
            </span>
            <span>
              Net payroll <strong>{currency(total)}</strong>
            </span>
          </div>
        )}
      </Card>
      {error && edit === null && (
        <Card className="text-red-600" role="alert">
          {error}{" "}
          {!data && (
            <Button variant="outline" onClick={() => retry(attempt + 1)}>
              Retry
            </Button>
          )}
        </Card>
      )}
      {feedback && (
        <p role="status" className="text-teal-700 dark:text-teal-300">
          {feedback}
        </p>
      )}
      {!data ? (
        !error && (
          <Card>
            <p role="status">Loading payroll…</p>
          </Card>
        )
      ) : (
        <>
          <Card className="space-y-3">
            <header className="items-center justify-between">
              <div>
                <h2>Salary grades</h2>
                <p>Set reusable base pay and rules for any designation.</p>
              </div>
              <Button onClick={() => openEditor("")} disabled={busy}>
                <Plus size={16} /> Add grade
              </Button>
            </header>
            {data.plans.length ? (
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Grade</th>
                    <th>Basis</th>
                    <th>Rate</th>
                    <th>Rules</th>
                    <th>Effective</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.plans.map((plan) => (
                    <tr key={plan.grade}>
                      <td className="font-medium">{plan.grade}</td>
                      <td>{payBases[plan.basis]}</td>
                      <td>{currency(plan.rate)}</td>
                      <td>{plan.components.length}</td>
                      <td>{plan.effective}</td>
                      <td>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => openEditor(plan.grade)}
                          aria-label={"Edit grade " + plan.grade}
                        >
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>Create a grade to begin assigning salary.</p>
            )}
          </Card>
          {edit !== null && (
            <SalaryPlanForm
              key={month + ":" + edit}
              plan={data.plans.find((item) => item.grade === edit)}
              month={month}
              busy={busy}
              existingGrades={data.plans.map((plan) => plan.grade)}
              saveError={error}
              onCancel={() => {
                setError("");
                setEdit(null);
              }}
              onSave={async (plan) => {
                const done = await save(() => api.plan(plan));
                if (done) setEdit(null);
                return done;
              }}
            />
          )}
          <Card className="space-y-3">
            <header className="items-center justify-between">
              <div>
                <h2>Employee payroll</h2>
                <p>
                  Assign a grade, review salary, and add individual adjustments.
                </p>
              </div>
              <NativeSelect
                aria-label="Select payroll employee"
                value={employeeId}
                disabled={busy}
                onChange={(event) => selectEmployee(event.target.value)}
              >
                <option value="">Choose employee</option>
                {data.employees.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.id}){item.active ? "" : " · Archived"}
                  </option>
                ))}
              </NativeSelect>
            </header>
            {!employee && (
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Grade</th>
                    <th>Gross</th>
                    <th>Deductions</th>
                    <th>Net</th>
                  </tr>
                </thead>
                <tbody>
                  {data.employees
                    .filter((item) => item.active || item.facts.activeDays)
                    .map((item) => (
                      <tr key={item.id}>
                        <td>
                          <Button
                            className="px-0"
                            variant="ghost"
                            onClick={() => selectEmployee(item.id)}
                          >
                            {item.name}
                          </Button>
                        </td>
                        <td>{item.assignment?.grade ?? "Unassigned"}</td>
                        <td>
                          {item.calculation
                            ? currency(item.calculation.gross)
                            : "—"}
                        </td>
                        <td>
                          {item.calculation
                            ? currency(item.calculation.deductions)
                            : "—"}
                        </td>
                        <td>
                          {item.calculation
                            ? currency(item.calculation.net)
                            : "—"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </Card>
          {employee && (
            <SalaryEmployee
              key={
                month +
                employee.id +
                JSON.stringify(employee.assignment) +
                JSON.stringify(employee.adjustment)
              }
              employee={employee}
              plans={data.plans}
              month={month}
              busy={busy}
              assign={(value) => save(() => api.assign(value))}
              adjust={(value) => save(() => api.adjust(value))}
            />
          )}
        </>
      )}
    </div>
  );
}
