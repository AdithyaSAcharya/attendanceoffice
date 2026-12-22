import { useEffect, useRef, useState } from "react";
import { Plus, Download, LockKeyhole, FileText } from "lucide-react";
import { dateKey } from "../shared/domain";
import {
  payBases,
  hasPayrollActivity,
  paymentStatus,
  type PaymentInput,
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
  approve: (month: string) => Promise<unknown>;
  excel: (month: string) => Promise<unknown>;
  slip: (month: string, id: string) => Promise<unknown>;
  recordPayment: (value: PaymentInput) => Promise<unknown>;
  clearPayment: (month: string, id: string, reason: string) => Promise<unknown>;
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
  const employeeDetails = useRef<HTMLDivElement>(null);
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
  async function save(
    operation: () => Promise<unknown>,
    message = "Saved. Payroll recalculated.",
    cancellable = false,
    reload = true,
  ) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const value = await operation();
      if (cancellable && !value) return false;
      if (reload) {
        const data = await api.load(month);
        setResult({ month, data });
        await onSaved();
      }
      setFeedback(message);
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
  useEffect(() => {
    if (employee?.id)
      employeeDetails.current?.scrollIntoView({ block: "start" });
  }, [employee?.id, month]);
  const currentMonth = dateKey().slice(0, 7);
  const approved = !!data?.approval;
  const eligible =
    data?.employees.filter(
      (item) =>
        hasPayrollActivity(item) || (month >= currentMonth && item.active),
    ) ?? [];
  const assigned = eligible.filter(
    (item) => !!item.calculation && hasPayrollActivity(item),
  );
  const totals = assigned.reduce(
    (sum, item) => ({
      gross: sum.gross + (item.calculation?.gross ?? 0),
      deductions: sum.deductions + (item.calculation?.deductions ?? 0),
      net: sum.net + (item.calculation?.net ?? 0),
    }),
    { gross: 0, deductions: 0, net: 0 },
  );
  const unassigned = eligible.filter(
    (item) => !item.calculation && hasPayrollActivity(item),
  ).length;
  const incomplete = eligible.reduce(
    (sum, item) => sum + item.facts.incompleteDays,
    0,
  );
  const negative = assigned.filter(
    (item) => (item.calculation?.net ?? 0) < 0,
  ).length;
  const pending = eligible.reduce(
    (sum, item) => sum + item.facts.pendingDays,
    0,
  );
  const paid = assigned.filter((item) => !!item.payment);
  const unpaid = assigned.filter(
    (item) => !item.payment && (item.calculation?.net ?? 0) > 0,
  );
  const paidAmount = paid.reduce(
    (sum, item) => sum + (item.calculation?.net ?? 0),
    0,
  );
  const actionReady =
    !approved &&
    month < currentMonth &&
    assigned.length > 0 &&
    !unassigned &&
    !incomplete &&
    !pending &&
    !negative;
  const exportSlip = (id: string) =>
    save(() => api.slip(month, id), "Salary slip saved.", true, false);
  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <header className="items-center justify-between">
          <div>
            <h2>Monthly payroll</h2>
            <p>
              {approved
                ? "Approved and locked"
                : month > currentMonth
                  ? "Future payroll planning"
                  : month === currentMonth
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
              Gross payroll <strong>{currency(totals.gross)}</strong>
            </span>
            <span>
              Deductions <strong>{currency(totals.deductions)}</strong>
            </span>
            <span>
              Net payroll <strong>{currency(totals.net)}</strong>
            </span>
          </div>
        )}
        {data && (
          <div className="rounded-lg border p-3 space-y-3">
            <header className="items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">
                  {approved ? "Approved payroll" : "Payroll approval"}
                </h3>
                <p>
                  {data.approval
                    ? "Locked by " +
                      data.approval.approvedBy +
                      " · " +
                      new Date(data.approval.approvedAt).toLocaleString("en-IN")
                    : month >= currentMonth
                      ? "Final approval becomes available after the calendar month ends."
                      : actionReady
                        ? "All payroll records are ready for approval."
                        : "Resolve missing assignments, incomplete shifts and negative salaries before approval."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void save(
                      () => api.excel(month),
                      "Payroll Excel workbook saved.",
                      true,
                      false,
                    )
                  }
                >
                  <Download size={16} /> Export payroll Excel
                </Button>
                {!approved && (
                  <Button
                    disabled={busy || !actionReady}
                    onClick={() =>
                      void save(
                        () => api.approve(month),
                        "Payroll approved and locked.",
                        true,
                      )
                    }
                  >
                    <LockKeyhole size={16} /> Approve and lock
                  </Button>
                )}
              </div>
            </header>
            {approved && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 border-t pt-3">
                <div>
                  <p>Employees paid</p>
                  <strong className="text-lg">{paid.length}</strong>
                </div>
                <div>
                  <p>Employees unpaid</p>
                  <strong className="text-lg">{unpaid.length}</strong>
                </div>
                <div>
                  <p>Paid amount</p>
                  <strong className="text-lg">{currency(paidAmount)}</strong>
                </div>
                <div>
                  <p>Outstanding amount</p>
                  <strong className="text-lg">
                    {currency(totals.net - paidAmount)}
                  </strong>
                </div>
              </div>
            )}
          </div>
        )}
        {!approved &&
          data &&
          (unassigned > 0 || incomplete > 0 || negative > 0) && (
            <div
              role="status"
              className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-1 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
            >
              <div className="font-semibold">Payroll needs review</div>
              {unassigned > 0 && (
                <div>
                  {unassigned}{" "}
                  {unassigned === 1 ? "employee needs" : "employees need"} a
                  salary assignment.
                </div>
              )}
              {incomplete > 0 && (
                <div>
                  {incomplete} attendance days need review after their scheduled
                  end or break return time.
                </div>
              )}
              {negative > 0 && (
                <div>
                  {negative}{" "}
                  {negative === 1 ? "employee has" : "employees have"}{" "}
                  deductions exceeding gross earnings.
                </div>
              )}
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
                <p>
                  {approved
                    ? "Salary grades captured at approval."
                    : "Set reusable base pay and rules for any designation."}
                </p>
              </div>
              {!approved && (
                <Button onClick={() => openEditor("")} disabled={busy}>
                  <Plus size={16} /> Add grade
                </Button>
              )}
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
                    {!approved && <th>Action</th>}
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
                      {!approved && (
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
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p>Create a grade to begin assigning salary.</p>
            )}
          </Card>
          {edit !== null && !approved && (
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
                  {approved
                    ? "Review locked salaries and record payments."
                    : "Assign a grade, review salary, and add individual adjustments."}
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
                    <th>Payment</th>
                    <th>Slip</th>
                  </tr>
                </thead>
                <tbody>
                  {eligible.map((item) => (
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
                      <td
                        className={
                          item.calculation && item.calculation.net < 0
                            ? "font-medium text-red-600"
                            : undefined
                        }
                      >
                        {item.calculation
                          ? currency(item.calculation.net)
                          : "—"}
                      </td>
                      <td>
                        <span
                          className={"pill " + (item.payment ? "Open" : "")}
                        >
                          {paymentStatus(item, approved)}
                        </span>
                      </td>
                      <td>
                        {item.calculation && (
                          <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() => void exportSlip(item.id)}
                            aria-label={"Download salary slip for " + item.name}
                          >
                            <FileText size={15} /> PDF
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          {employee && (
            <div ref={employeeDetails} className="scroll-mt-4">
              <SalaryEmployee
                key={
                  month +
                  employee.id +
                  JSON.stringify(employee.assignment) +
                  JSON.stringify(employee.adjustment) +
                  JSON.stringify(employee.payment) +
                  approved
                }
                employee={employee}
                plans={data.plans}
                month={month}
                busy={busy}
                locked={approved}
                onSlip={() => exportSlip(employee.id)}
                recordPayment={(value) =>
                  save(() => api.recordPayment(value), "Payment recorded.")
                }
                clearPayment={(reason) =>
                  save(
                    () => api.clearPayment(month, employee.id, reason),
                    "Payment marked unpaid.",
                  )
                }
                assign={(value) => save(() => api.assign(value))}
                adjust={(value) => save(() => api.adjust(value))}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
