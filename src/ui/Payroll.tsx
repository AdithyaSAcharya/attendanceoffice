import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Download, LockKeyhole, Eye, Layers } from "lucide-react";
import { PageGuide, DetailPage, pageGuides } from "./components/PageLayout";
import { dateKey, days, offset } from "../shared/domain";
import {
  payBases,
  approvalForEmployee,
  LEGACY_PAYROLL_FIRM,
  type PayrollEmployee,
  type PayrollFirmScope,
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
  load: (month: string, firmId?: string) => Promise<PayrollReview>;
  plan: (plan: SalaryPlan) => Promise<unknown>;
  assign: (value: SalaryAssignment) => Promise<unknown>;
  adjust: (value: Adjustment) => Promise<unknown>;
  netOverride: (value: NetOverrideInput) => Promise<unknown>;
  approve: (month: string, firmId?: string) => Promise<unknown>;
  excel: (month: string, firmId?: string) => Promise<unknown>;
  paymentExport: (month: string, firmId?: string) => Promise<unknown>;
  accountingExport: (month: string, firmId?: string) => Promise<unknown>;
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
  const [firmId, setFirmId] = useState("");
  const [employeeId, selectEmployee] = useState(initialEmployee);
  const [previewId, setPreviewId] = useState("");
  const previewScroll = useRef(0);
  const [showGrades, setShowGrades] = useState(false);
  const [query, setQuery] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const [result, setResult] = useState<{
    month: string;
    firmId: string;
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
    api.load(month, firmId || undefined).then(
      (data) => {
        if (active) setResult({ month, firmId, data });
      },
      (problem: unknown) => {
        if (active) handleError(problem);
      },
    );
    return () => {
      active = false;
    };
  }, [api, month, firmId, revision, attempt, onExpired]);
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
        const data = await api.load(month, firmId || undefined);
        setResult({ month, firmId, data });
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
  const data =
    result?.month === month && result.firmId === firmId
      ? result.data
      : undefined;
  function openEditor(grade: string) {
    setError("");
    setFeedback("");
    setEdit(grade);
  }
  const employee = data?.employees.find((item) => item.id === employeeId);
  const currentMonth = dateKey().slice(0, 7);
  const eligible =
    data?.employees.filter(
      (item) =>
        hasPayrollActivity(item) || (month >= currentMonth && item.active),
    ) ?? [];
  const approvalFor = (person: PayrollEmployee) =>
    data ? approvalForEmployee(data, person) : undefined;
  const activity = eligible.filter(hasPayrollActivity);
  const approved = employee
    ? !!approvalFor(employee)
    : !!data?.approval ||
      (activity.length > 0 &&
        activity.every((person) => !!approvalFor(person)));
  const scopes = data?.firmScopes ?? [];
  const activeScopes = scopes.filter((scope) => scope.employeeCount > 0);
  const visiblePlans = employee?.approval?.firmId
    ? (scopes.find((scope) => scope.id === employee.approval?.firmId)?.plans ??
      data?.plans ??
      [])
    : (data?.plans ?? []);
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
    (item) =>
      approvalFor(item) && !item.payment && (item.calculation?.net ?? 0) > 0,
  );
  const paidAmount = paid.reduce(
    (sum, item) => sum + (item.calculation?.net ?? 0),
    0,
  );
  const approvedCount = assigned.filter(
    (person) => !!approvalFor(person),
  ).length;
  const outstandingAmount = unpaid.reduce(
    (sum, item) => sum + (item.calculation?.net ?? 0),
    0,
  );
  const approvalDate = offset(days(month + "-01", "Monthly").at(-1)!, 1);
  function targetScope(person?: PayrollEmployee) {
    const id =
      person?.firmId ||
      firmId ||
      (activeScopes.length === 1 ? activeScopes[0].id : "");
    return scopes.find((scope) => scope.id === id);
  }
  function canApprove(scope?: PayrollFirmScope) {
    return (
      !!scope &&
      scope.id !== LEGACY_PAYROLL_FIRM &&
      !scope.approval &&
      month < currentMonth &&
      scope.employeeCount > 0 &&
      !scope.unassigned &&
      !scope.incomplete &&
      !scope.pending &&
      !scope.negative
    );
  }
  function approvalDescription(scope?: PayrollFirmScope) {
    const approval = scope?.approval ?? data?.approval;
    if (approval)
      return (
        "Locked by " +
        approval.approvedBy +
        " · " +
        new Date(approval.approvedAt).toLocaleString("en-IN")
      );
    if (approved && !scope)
      return "All included firms are approved and locked.";
    if (!scope)
      return "Select a firm to review and approve its payroll independently.";
    if (month >= currentMonth)
      return (
        "Approval opens on " +
        new Date(approvalDate + "T12:00").toLocaleDateString("en-GB", {
          day: "numeric",
          month: "long",
          year: "numeric",
        }) +
        ", after this payroll month ends."
      );
    if (canApprove(scope))
      return "All records for this firm are ready for approval.";
    if (!scope.employeeCount)
      return "No employees with payroll activity in the selected firm.";
    return "Resolve missing salary assignments, incomplete shifts and negative salaries for this firm before approval.";
  }
  const overviewTarget = targetScope(employee);
  const actionReady = canApprove(overviewTarget);
  const approvalMessage = approvalDescription(overviewTarget);
  const approveMonth = (scope?: PayrollFirmScope) =>
    scope
      ? save(
          () => api.approve(month, scope.id),
          scope.name + " payroll approved and locked.",
          true,
        )
      : Promise.resolve(false);
  function employeeApproval(person?: PayrollEmployee) {
    if (!data || !person || approvalFor(person)) return null;
    const scope = targetScope(person);
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h2 className="mb-1">
            Firm payroll approval{scope ? " · " + scope.name : ""}
          </h2>
          <p>{approvalDescription(scope)}</p>
          <p className="text-xs mt-1">
            Approval locks salaries for this firm and month, then enables
            payment recording and financial exports.
          </p>
        </div>
        <Button
          disabled={busy || !canApprove(scope)}
          onClick={() => void approveMonth(scope)}
        >
          <LockKeyhole size={16} /> Approve and lock firm
        </Button>
      </Card>
    );
  }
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
          if (firmId === LEGACY_PAYROLL_FIRM) setFirmId("");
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
      {employeeApproval(slipEmployee)}
      {data && slipEmployee?.calculation ? (
        <>
          {!approvalFor(slipEmployee) && (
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
          {visiblePlans.length ? (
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
                {visiblePlans.map((plan) => (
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
        {employeeApproval(employee)}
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
          plans={visiblePlans}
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
          <div className="flex flex-wrap gap-3 items-end">
            <label>
              Firm
              <NativeSelect
                aria-label="Payroll firm"
                disabled={busy}
                value={firmId}
                onChange={(event) => {
                  setFirmId(event.target.value);
                  selectEmployee("");
                  setQuery("");
                  setFeedback("");
                  setError("");
                }}
              >
                <option value="">All firms</option>
                {(data?.firmScopes ?? result?.data.firmScopes ?? []).map(
                  (scope) => (
                    <option key={scope.id} value={scope.id}>
                      {scope.name}
                      {scope.approval ? " · Approved" : ""}
                    </option>
                  ),
                )}
              </NativeSelect>
            </label>
            {monthPicker}
          </div>
        </header>
        {data && !firmId && activeScopes.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {activeScopes.map((scope) => (
              <Button
                key={scope.id}
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setFirmId(scope.id);
                  selectEmployee("");
                  setFeedback("");
                  setQuery("");
                }}
              >
                {scope.name} · {scope.employeeCount} ·{" "}
                {scope.approval ? "Approved" : "Draft"}
              </Button>
            ))}
          </div>
        )}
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
                    () => api.excel(month, firmId || undefined),
                    "Payroll Excel workbook saved.",
                    true,
                    false,
                  )
                }
              >
                <Download size={16} /> Export payroll Excel
              </Button>
              <Button
                variant="outline"
                disabled={busy || !approvedCount}
                onClick={() =>
                  void save(
                    () => api.paymentExport(month, firmId || undefined),
                    "Payment workbook saved.",
                    true,
                    false,
                  )
                }
              >
                <Download size={16} /> Payment export
              </Button>
              <Button
                variant="outline"
                disabled={busy || !approvedCount}
                onClick={() =>
                  void save(
                    () => api.accountingExport(month, firmId || undefined),
                    "Accounting workbook saved.",
                    true,
                    false,
                  )
                }
              >
                <Download size={16} /> Accounting report
              </Button>
              {!approved && (
                <Button
                  disabled={busy || !actionReady}
                  onClick={() => void approveMonth(overviewTarget)}
                >
                  <LockKeyhole size={16} /> Approve and lock firm
                </Button>
              )}
            </div>
            <p className="text-xs">
              Payment and accounting exports include approved salaries only. The
              payment export contains bank details for unpaid transfers.
            </p>
            {approvedCount > 0 && (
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
                  <p>Approved outstanding</p>
                  <strong className="text-lg">
                    {currency(outstandingAmount)}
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
                            {paymentStatus(item, !!approvalFor(item))}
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
