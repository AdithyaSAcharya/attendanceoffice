import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Download, LockKeyhole, Eye, Layers } from "lucide-react";
import { PageGuide, DetailPage, pageGuides } from "./components/PageLayout";
import { dateKey, days, offset } from "../shared/domain";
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
import { FinalPayOverride, type NetOverrideInput } from "./FinalPayOverride";
import { makeSalarySlip } from "../shared/salarySlip";
import { SalarySlipPreview } from "./SalarySlipPreview";

export type PayrollAPI = {
  load: (month: string) => Promise<PayrollReview>;
  plan: (plan: SalaryPlan) => Promise<unknown>;
  assign: (value: SalaryAssignment) => Promise<unknown>;
  adjust: (value: Adjustment) => Promise<unknown>;
  netOverride: (value: NetOverrideInput) => Promise<unknown>;
  approve: (month: string) => Promise<unknown>;
  excel: (month: string) => Promise<unknown>;
  slip: (month: string, id: string) => Promise<unknown>;
  recordPayment: (value: PaymentInput) => Promise<unknown>;
  clearPayment: (month: string, id: string, reason: string) => Promise<unknown>;
};
export function Payroll({
  api,
  initialEmployee,
  onProfile,
  onExpired,
  onSaved,
  revision,
}: {
  api: PayrollAPI;
  initialEmployee: string;
  onProfile: (id: string) => void;
  onExpired: () => void;
  onSaved: () => Promise<boolean>;
  revision: unknown;
}) {
  const [month, setMonth] = useState(dateKey().slice(0, 7));
  const [employeeId, selectEmployee] = useState(initialEmployee);
  const [previewId, setPreviewId] = useState("");
  const previewScroll = useRef(0);
  const [showGrades, setShowGrades] = useState(false);
  const [query, setQuery] = useState("");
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
  const approvalDate = offset(days(month + "-01", "Monthly").at(-1)!, 1);
  const approvalMessage = data?.approval
    ? "Locked by " +
      data.approval.approvedBy +
      " · " +
      new Date(data.approval.approvedAt).toLocaleString("en-IN")
    : month >= currentMonth
      ? "Approval opens on " +
        new Date(approvalDate + "T12:00").toLocaleDateString("en-GB", {
          day: "numeric",
          month: "long",
          year: "numeric",
        }) +
        ", after this payroll month ends."
      : actionReady
        ? "All payroll records are ready for approval."
        : "Resolve missing salary assignments, incomplete shifts and negative salaries before approval.";
  const approveMonth = () =>
    save(() => api.approve(month), "Payroll approved and locked.", true);
  const employeeApproval =
    data && !approved ? (
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h2 className="mb-1">Monthly payroll approval</h2>
          <p>{approvalMessage}</p>
          <p className="text-xs mt-1">
            Saving final pay fixes the employee’s draft net amount. Approval
            locks every employee’s salary for this month and enables payment
            recording.
          </p>
        </div>
        <Button
          disabled={busy || !actionReady}
          onClick={() => void approveMonth()}
        >
          <LockKeyhole size={16} /> Approve and lock month
        </Button>
      </Card>
    ) : null;
  function openPreview(id: string) {
    previewScroll.current = window.scrollY;
    setError("");
    setFeedback("");
    setPreviewId(id);
  }
  const exportSlip = (id: string) =>
    save(() => api.slip(month, id), "Salary slip saved.", true, false);
  const employeeBackLabel = initialEmployee
    ? "Back to employee profile"
    : "Back to payroll";
  function backFromEmployee() {
    if (initialEmployee) {
      onProfile(initialEmployee);
      return;
    }
    selectEmployee("");
    setError("");
    setFeedback("");
  }
  const monthPicker = (
    <label>
      Payroll month
      <Input
        type="month"
        min="2000-01"
        max="2099-12"
        disabled={busy}
        value={month}
        onChange={(event) => {
          if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(event.target.value)) return;
          setMonth(event.target.value);
          setEdit(null);
          setFeedback("");
        }}
      />
    </label>
  );
  const employeePicker = data ? (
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
  ) : null;
  const messages = (
    <>
      {error && (
        <Card role="alert" className="text-red-600">
          {error}
        </Card>
      )}
      {feedback && (
        <p role="status" className="text-teal-700 dark:text-teal-300">
          {feedback}
        </p>
      )}
    </>
  );
  const slipEmployee = data?.employees.find((item) => item.id === previewId);
  const saveNetOverride = (value: NetOverrideInput) =>
    save(() => api.netOverride(value), "Final salary updated.");
  const previewPage = previewId ? (
    <DetailPage
      title="Salary slip preview"
      context={slipEmployee ? slipEmployee.name + " · " + month : month}
      guide={{
        description: "Review the salary slip before saving a PDF.",
        actions: [
          "Verify the employee, month and payment status",
          "Check attendance, earnings, deductions and net salary",
          "Download the PDF when you are ready",
        ],
      }}
      backLabel={employeeId ? "Back to salary details" : "Back to payroll"}
      onBack={() => {
        setPreviewId("");
        setError("");
        setFeedback("");
        requestAnimationFrame(() => window.scrollTo(0, previewScroll.current));
      }}
      busy={busy}
    >
      {messages}
      {employeeApproval}
      {data && slipEmployee?.calculation ? (
        <>
          {!approved && (
            <FinalPayOverride
              key={
                month +
                slipEmployee.id +
                JSON.stringify(slipEmployee.netOverride) +
                slipEmployee.calculation.net
              }
              employee={slipEmployee}
              month={month}
              busy={busy}
              save={saveNetOverride}
            />
          )}
          <SalarySlipPreview
            slip={makeSalarySlip(month, data, slipEmployee)}
            busy={busy}
            onDownload={() => void exportSlip(previewId)}
          />
        </>
      ) : (
        <Card>
          <p>
            {data
              ? "No salary slip is available for this employee."
              : "Loading salary slip…"}
          </p>
        </Card>
      )}
    </DetailPage>
  ) : null;
  function withPreview(content: ReactNode) {
    return (
      <>
        <div hidden={!!previewId}>{content}</div>
        {previewPage}
      </>
    );
  }
  if (data && edit !== null && !approved)
    return (
      <SalaryPlanForm
        key={month + ":" + edit}
        plan={data.plans.find((item) => item.grade === edit)}
        month={month}
        busy={busy}
        existingGrades={data.plans.map((plan) => plan.grade)}
        saveError={error}
        backLabel={
          showGrades
            ? "Back to salary grades"
            : employeeId
              ? "Back to salary details"
              : "Back to payroll"
        }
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
    );
  if (data && showGrades)
    return (
      <DetailPage
        title={approved ? "Approved salary grades" : "Salary grades"}
        context={month}
        guide={{
          description:
            "Manage the reusable salary structure for employee designations.",
          actions: [
            "Review base salary and attendance calculation methods",
            "Create or revise a grade from the selected month",
            "View the locked grade versions for approved payroll",
          ],
        }}
        backLabel={employeeId ? "Back to salary details" : "Back to payroll"}
        onBack={() => {
          setShowGrades(false);
          setError("");
          setFeedback("");
        }}
        busy={busy}
        wide
      >
        {messages}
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
      </DetailPage>
    );
  if (data && employee)
    return withPreview(
      <DetailPage
        key={employee.id}
        title="Employee salary details"
        context={employee.name + " · " + employee.id}
        guide={{
          description:
            "Review the selected employee’s salary and monthly breakdown.",
          actions: approved
            ? [
                "Review daily earnings and locked monthly deductions",
                "Record or correct the payment status",
                "Preview and download an approved salary slip",
              ]
            : [
                "Assign a salary grade or individual rate",
                "Review daily earnings, attendance and monthly adjustments",
                "Preview and download a provisional salary slip",
              ],
        }}
        backLabel={employeeBackLabel}
        onBack={backFromEmployee}
        busy={busy}
        wide
      >
        <Card className="flex flex-wrap items-end gap-4">
          {monthPicker}
          {!initialEmployee && <label>Employee{employeePicker}</label>}
          <div className="ml-auto flex flex-wrap gap-2">
            {!initialEmployee && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => onProfile(employee.id)}
              >
                Employee profile
              </Button>
            )}
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setShowGrades(true)}
            >
              <Layers size={16} />{" "}
              {approved ? "View approved grades" : "Manage salary grades"}
            </Button>
            {!approved && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => openEditor("")}
              >
                <Plus size={16} /> Add grade
              </Button>
            )}
          </div>
        </Card>
        {messages}
        {employeeApproval}
        <SalaryEmployee
          key={
            month +
            employee.id +
            JSON.stringify(employee.assignment) +
            JSON.stringify(employee.adjustment) +
            JSON.stringify(employee.netOverride) +
            JSON.stringify(employee.payment) +
            approved
          }
          employee={employee}
          plans={data.plans}
          month={month}
          busy={busy}
          locked={approved}
          onSlip={() => openPreview(employee.id)}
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
          netOverride={saveNetOverride}
        />
      </DetailPage>,
    );
  if (initialEmployee)
    return withPreview(
      <DetailPage
        title="Employee salary details"
        context={initialEmployee}
        guide={{
          description:
            "Review payroll for the employee selected in their profile.",
          actions: ["Choose a payroll month", "Return to the employee profile"],
        }}
        backLabel={employeeBackLabel}
        onBack={backFromEmployee}
        busy={busy}
      >
        <Card className="space-y-3">
          {monthPicker}
          {messages}
          {data ? (
            <p>This employee is not included in the selected payroll month.</p>
          ) : error ? (
            <Button variant="outline" onClick={() => retry(attempt + 1)}>
              Retry
            </Button>
          ) : (
            <p role="status">Loading employee salary details…</p>
          )}
        </Card>
      </DetailPage>,
    );
  return withPreview(
    <div className="space-y-5">
      <PageGuide guide={pageGuides.Payroll} />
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
          {monthPicker}
        </header>
        {data && (
          <div className="payroll-metrics">
            {(
              [
                ["Employees", String(assigned.length)],
                ["Gross payroll", currency(totals.gross)],
                ["Deductions", currency(totals.deductions)],
                ["Net payroll", currency(totals.net)],
              ] as const
            ).map(([label, value]) => (
              <div
                key={label}
                className={
                  "payroll-metric " +
                  (label === "Net payroll" ? "payroll-net" : "")
                }
              >
                <p className="text-xs mb-1">{label}</p>
                <strong className="payroll-value">{value}</strong>
              </div>
            ))}
          </div>
        )}
        {data && (
          <div className="payroll-approval space-y-3">
            <header className="items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">
                  {approved ? "Approved payroll" : "Payroll approval"}
                </h3>
                <p>{approvalMessage}</p>
              </div>
            </header>
            <div className="payroll-actions">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setShowGrades(true)}
              >
                <Layers size={16} />{" "}
                {approved ? "View approved grades" : "Manage salary grades"}
              </Button>
              {!approved && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => openEditor("")}
                >
                  <Plus size={16} /> Add grade
                </Button>
              )}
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
                  onClick={() => void approveMonth()}
                >
                  <LockKeyhole size={16} /> Approve and lock
                </Button>
              )}
            </div>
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
                <h2>Employee payroll</h2>
                <p>
                  {approved
                    ? "Review locked salaries and record payments."
                    : "Assign a grade, review salary, and add individual adjustments."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 items-end">
                <Input
                  type="search"
                  aria-label="Search payroll employees"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Name or employee ID"
                  className="w-52"
                />
                {employeePicker}
              </div>
            </header>
            {!employee && (
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Grade</th>
                    <th>Firm</th>
                    <th>Gross</th>
                    <th>Deductions</th>
                    <th>Net</th>
                    <th>Payment</th>
                    <th>Slip</th>
                  </tr>
                </thead>
                <tbody>
                  {eligible
                    .filter((item) =>
                      [
                        item.name,
                        item.id,
                        item.department,
                        item.firm,
                        item.assignment?.grade ?? "",
                      ]
                        .join(" ")
                        .toLowerCase()
                        .includes(query.trim().toLowerCase()),
                    )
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
                        <td>{item.firm || "—"}</td>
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
                              onClick={() => openPreview(item.id)}
                              aria-label={
                                "Preview salary slip for " + item.name
                              }
                            >
                              <Eye size={15} /> Preview
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </div>,
  );
}
