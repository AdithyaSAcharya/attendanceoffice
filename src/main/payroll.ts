import {
  calculatePay,
  approvalForEmployee,
  LEGACY_PAYROLL_FIRM,
  type PayrollFirmScope,
  calculateDailyPay,
  type PayrollFacts,
  hasPayrollActivity,
  paymentInputSchema,
  type PaymentInput,
  type PayrollPayment,
  type PayrollApproval,
  salaryPlanSchema,
  type Adjustment,
  type NetOverride,
  type PayrollReview,
  type PayrollEmployee,
  type SalaryAssignment,
  type SalaryPlan,
} from "../shared/payroll";
import type { open } from "./store";
import { dateKey, days } from "../shared/domain";
import { parsePayrollSnapshot } from "./payrollSnapshot";

type Store = ReturnType<typeof open>;
export function payrollStore(
  store: Pick<
    Store,
    "all" | "run" | "roster" | "firmIdentityAt" | "payrollAttendance"
  >,
) {
  function planAt(grade: string, month: string): SalaryPlan | undefined {
    const row = store.all(
      "SELECT * FROM salary_plans WHERE grade=? AND effective<=? ORDER BY effective DESC LIMIT 1",
      grade,
      month,
    )[0];
    return (
      row &&
      salaryPlanSchema.parse({ ...row, components: JSON.parse(row.components) })
    );
  }
  function approvalAt(
    month: string,
  ): (PayrollApproval & { snapshot: string }) | undefined {
    return store.all("SELECT * FROM payroll_approvals WHERE month=?", month)[0];
  }
  type FirmApprovalRow = PayrollApproval & {
    firmId: string;
    firmName: string;
    snapshot: string;
  };
  function firmApprovals(month: string): FirmApprovalRow[] {
    return store.all(
      "SELECT * FROM firm_payroll_approvals WHERE month=?",
      month,
    );
  }
  function requireDraft(month: string, id?: string) {
    if (approvalAt(month))
      throw Error("This payroll month is approved and locked");
    if (id) {
      const monthEnd = days(month + "-01", "Monthly").at(-1)!;
      const firmId =
        store.firmIdentityAt(id, monthEnd)?.id ??
        store.roster().find((e) => e.id === id)?.firmId;
      if (
        firmApprovals(month).some(
          (row) =>
            row.firmId === firmId ||
            parsePayrollSnapshot(JSON.parse(row.snapshot)).employees.some(
              (e) => e.id === id,
            ),
        )
      )
        throw Error("This employee's firm payroll is approved and locked");
    }
  }
  function savePlan(plan: SalaryPlan) {
    requireDraft(plan.effective);
    if (
      !store.all("SELECT 1 FROM salary_plans WHERE grade=?", plan.grade)
        .length &&
      store.all(
        "SELECT 1 FROM salary_plans WHERE grade=? COLLATE NOCASE",
        plan.grade,
      ).length
    )
      throw Error("A salary grade with this name already exists");
    store.run(
      "INSERT INTO salary_plans VALUES(?,?,?,?,?) ON CONFLICT(grade,effective) DO UPDATE SET basis=excluded.basis,rate=excluded.rate,components=excluded.components",
      plan.grade,
      plan.effective,
      plan.basis,
      plan.rate,
      JSON.stringify(plan.components),
    );
  }
  function assign(item: SalaryAssignment) {
    requireDraft(item.effective, item.id);
    if (!store.all("SELECT id FROM employees WHERE id=?", item.id).length)
      throw Error("Employee not found");
    if (!planAt(item.grade, item.effective))
      throw Error("Choose a salary grade effective by this month");
    store.run(
      "INSERT INTO salary_assignments VALUES(?,?,?,?) ON CONFLICT(id,effective) DO UPDATE SET grade=excluded.grade,rate=excluded.rate",
      item.id,
      item.effective,
      item.grade,
      item.rate,
    );
  }
  function adjust(item: Adjustment) {
    requireDraft(item.month, item.id);
    if (!store.all("SELECT id FROM employees WHERE id=?", item.id).length)
      throw Error("Employee not found");
    if ((item.earning || item.deduction) && !item.reason)
      throw Error("Enter a reason for the adjustment");
    if (!item.earning && !item.deduction) {
      store.run(
        "DELETE FROM salary_adjustments WHERE id=? AND month=?",
        item.id,
        item.month,
      );
      return;
    }
    const assignment = store.all(
      "SELECT grade FROM salary_assignments WHERE id=? AND effective<=? ORDER BY effective DESC LIMIT 1",
      item.id,
      item.month,
    )[0];
    if (!assignment || !planAt(assignment.grade, item.month))
      throw Error(
        "Assign a salary grade for this month before adding an adjustment",
      );
    store.run(
      "INSERT INTO salary_adjustments VALUES(?,?,?,?,?) ON CONFLICT(id,month) DO UPDATE SET earning=excluded.earning,deduction=excluded.deduction,reason=excluded.reason",
      item.id,
      item.month,
      item.earning,
      item.deduction,
      item.reason,
    );
  }
  function setNetOverride(
    item: Omit<NetOverride, "net"> & { net: number | null },
  ) {
    requireDraft(item.month, item.id);
    if (!store.all("SELECT id FROM employees WHERE id=?", item.id).length)
      throw Error("Employee not found");
    if (item.net === null) {
      store.run(
        "DELETE FROM salary_net_overrides WHERE id=? AND month=?",
        item.id,
        item.month,
      );
      return;
    }
    const employee = draft(item.month).employees.find(
      (person) => person.id === item.id,
    );
    if (!employee?.calculation)
      throw Error("Assign a salary grade before setting final pay");
    store.run(
      "INSERT INTO salary_net_overrides VALUES(?,?,?,?) ON CONFLICT(id,month) DO UPDATE SET net=excluded.net,reason=excluded.reason",
      item.id,
      item.month,
      item.net,
      item.reason,
    );
    if (item.waiveAttendanceDeductions === true)
      store.run(
        "INSERT OR IGNORE INTO salary_deduction_waivers VALUES(?,?)",
        item.id,
        item.month,
      );
    else if (item.waiveAttendanceDeductions === false)
      store.run(
        "DELETE FROM salary_deduction_waivers WHERE id=? AND month=?",
        item.id,
        item.month,
      );
  }
  function draft(month: string): PayrollReview {
    const plans = store
      .all(
        "SELECT DISTINCT grade FROM salary_plans WHERE effective<=? ORDER BY grade",
        month,
      )
      .map(({ grade }) => planAt(grade, month)!);
    const byGrade = new Map(plans.map((plan) => [plan.grade, plan]));
    const assignments = new Map<string, SalaryAssignment>(
      store
        .all(
          "SELECT a.* FROM salary_assignments a WHERE effective=(SELECT max(effective) FROM salary_assignments b WHERE b.id=a.id AND b.effective<=?)",
          month,
        )
        .map((item) => [item.id, item]),
    );
    const adjustments = new Map<string, Adjustment>(
      store
        .all("SELECT * FROM salary_adjustments WHERE month=?", month)
        .map((item) => [item.id, item]),
    );
    const overrides = new Map<string, NetOverride>(
      store
        .all(
          "SELECT n.*,EXISTS(SELECT 1 FROM salary_deduction_waivers w WHERE w.id=n.id AND w.month=n.month) waived FROM salary_net_overrides n WHERE n.month=?",
          month,
        )
        .map(({ waived, ...item }) => [
          item.id,
          { ...item, ...(waived ? { waiveAttendanceDeductions: true } : {}) },
        ]),
    );
    const monthEnd = days(month + "-01", "Monthly").at(-1)!;
    const attendance = store.payrollAttendance(month);
    const employees = store.roster().map((employee) => {
      const assignment = assignments.get(employee.id);
      const plan = assignment && byGrade.get(assignment.grade);
      const adjustment = adjustments.get(employee.id);
      const netOverride = overrides.get(employee.id);
      const firm = store.firmIdentityAt(employee.id, monthEnd) ?? {
        id: employee.firmId,
        name: employee.firm,
      };
      const { facts, days } = attendance.get(employee.id)!;
      const calculation =
        plan && assignment
          ? calculatePay(plan, assignment, facts, adjustment, netOverride)
          : undefined;
      return {
        id: employee.id,
        name: employee.name,
        department: employee.department ?? "",
        firmId: firm.id,
        firm: firm.name,
        active: employee.active,
        assignment,
        facts,
        adjustment,
        netOverride,
        calculation,
        dailyBreakdown:
          plan && calculation
            ? calculateDailyPay(plan, facts, days, calculation)
            : undefined,
      };
    });
    return { plans, employees };
  }
  // Older approvals captured monthly quantities but no dated allocation.
  // Reconstruct only if current attendance facts and the frozen calculation agree.
  function reconstructDaily(
    employee: PayrollEmployee,
    plans: SalaryPlan[],
    attendance: ReturnType<Store["payrollAttendance"]>,
  ) {
    const current = attendance.get(employee.id);
    const plan = plans.find(
      (item) => item.grade === employee.assignment?.grade,
    );
    if (!current || !plan || !employee.assignment || !employee.calculation)
      return {};
    const keys = Object.keys(employee.facts) as (keyof PayrollFacts)[];
    if (keys.some((key) => current.facts[key] !== employee.facts[key]))
      return {};
    const calculated = calculatePay(
      plan,
      employee.assignment,
      current.facts,
      employee.adjustment,
      employee.netOverride,
    );
    const frozen = employee.calculation;
    if (
      calculated.gross !== frozen.gross ||
      calculated.deductions !== frozen.deductions ||
      calculated.net !== frozen.net ||
      calculated.lines.length !== frozen.lines.length ||
      calculated.lines.some((line, index) => {
        const saved = frozen.lines[index];
        return (Object.keys(line) as (keyof typeof line)[]).some(
          (key) => line[key] !== saved[key],
        );
      })
    )
      return {};
    return {
      dailyBreakdown: calculateDailyPay(
        plan,
        current.facts,
        current.days,
        calculated,
      ),
      dailyBreakdownReconstructed: true,
    };
  }
  function scopeFor(employee: PayrollEmployee) {
    return employee.firmId ?? LEGACY_PAYROLL_FIRM;
  }
  function describeApproval(row: PayrollApproval): PayrollApproval {
    return {
      month: row.month,
      approvedAt: row.approvedAt,
      approvedBy: row.approvedBy,
      ...(row.firmId ? { firmId: row.firmId, firmName: row.firmName } : {}),
    };
  }
  function frozenEmployees(
    month: string,
    frozen: PayrollReview,
    approval: PayrollApproval,
    paymentTable: "payroll_payments" | "firm_payroll_payments",
  ) {
    const legacyAttendance = frozen.employees.some(
      (employee) => !employee.dailyBreakdown,
    )
      ? store.payrollAttendance(month)
      : undefined;
    const paymentRows =
      paymentTable === "firm_payroll_payments"
        ? store.all(
            "SELECT month,id,paidDate,method,reference,recordedBy,recordedAt FROM firm_payroll_payments WHERE month=? AND firmId=?",
            month,
            approval.firmId,
          )
        : store.all("SELECT * FROM payroll_payments WHERE month=?", month);
    const payments = new Map<string, PayrollPayment>(
      paymentRows.map((row) => [row.id, row]),
    );
    return frozen.employees.map((employee) => ({
      ...employee,
      ...(approval.firmId ? { approval } : {}),
      ...(!employee.dailyBreakdown && legacyAttendance
        ? reconstructDaily(employee, frozen.plans, legacyAttendance)
        : {}),
      payment: payments.get(employee.id),
    }));
  }
  function review(month: string, firmId?: string): PayrollReview {
    const legacy = approvalAt(month);
    const scopes = new Map<string, PayrollFirmScope>(
      store
        .all("SELECT id,name FROM firms ORDER BY name")
        .map((firm) => [
          firm.id,
          {
            ...firm,
            employeeCount: 0,
            unassigned: 0,
            incomplete: 0,
            pending: 0,
            negative: 0,
          },
        ]),
    );
    const defineScope = (
      id: string,
      name: string,
      approval?: PayrollApproval,
      plans?: SalaryPlan[],
    ) => {
      const old = scopes.get(id);
      const scope: PayrollFirmScope = {
        id,
        name: old?.name ?? name,
        employeeCount: 0,
        unassigned: 0,
        incomplete: 0,
        pending: 0,
        negative: 0,
      };
      if (approval) {
        scope.approval = approval;
        scope.plans = plans;
        scope.name = name;
      }
      scopes.set(id, scope);
    };
    let report: PayrollReview;
    if (legacy) {
      const frozen = parsePayrollSnapshot(JSON.parse(legacy.snapshot));
      const approval = describeApproval(legacy);
      report = {
        ...frozen,
        approval,
        employees: frozenEmployees(month, frozen, approval, "payroll_payments"),
      };
      for (const employee of report.employees)
        defineScope(
          scopeFor(employee),
          employee.firmId ? employee.firm || "Firm" : "Historical payroll",
          approval,
          frozen.plans,
        );
    } else {
      const live = draft(month);
      const lockedIds = new Set<string>();
      const lockedFirms = new Set<string>();
      const approvedEmployees: PayrollEmployee[] = [];
      for (const row of firmApprovals(month)) {
        const frozen = parsePayrollSnapshot(JSON.parse(row.snapshot));
        const approval = describeApproval(row);
        lockedFirms.add(row.firmId);
        defineScope(row.firmId, row.firmName, approval, frozen.plans);
        for (const employee of frozenEmployees(
          month,
          frozen,
          approval,
          "firm_payroll_payments",
        )) {
          if (lockedIds.has(employee.id))
            throw Error("An employee appears in multiple approved firms");
          lockedIds.add(employee.id);
          approvedEmployees.push({
            ...employee,
            firmId: row.firmId,
            firm: row.firmName,
          });
        }
      }
      report = {
        ...live,
        employees: [
          ...approvedEmployees,
          ...live.employees.filter(
            (employee) =>
              !lockedIds.has(employee.id) &&
              !lockedFirms.has(scopeFor(employee)),
          ),
        ].sort((a, b) => a.name.localeCompare(b.name)),
      };
      for (const employee of report.employees) {
        const id = scopeFor(employee);
        if (!scopes.has(id))
          defineScope(id, employee.firm || "Historical payroll");
      }
    }
    for (const employee of report.employees) {
      if (!hasPayrollActivity(employee)) continue;
      const scope = scopes.get(scopeFor(employee))!;
      scope.employeeCount++;
      if (!employee.calculation) scope.unassigned++;
      scope.incomplete += employee.facts.incompleteDays;
      scope.pending += employee.facts.pendingDays;
      if ((employee.calculation?.net ?? 0) < 0) scope.negative++;
    }
    const firmScopes = [...scopes.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    if (!firmId) return { ...report, firmScopes };
    const scope = scopes.get(firmId);
    if (!scope) throw Error("Firm not found in this payroll month");
    return {
      plans: scope.plans ?? report.plans,
      employees: report.employees.filter(
        (employee) => scopeFor(employee) === firmId,
      ),
      approval: scope.approval,
      scope: { id: firmId, name: scope.name },
      firmScopes,
    };
  }
  function readyForApproval(month: string, firmId?: string) {
    requireDraft(month);
    if (month >= dateKey().slice(0, 7))
      throw Error("Approve payroll after the calendar month ends");
    const approvedFirms = firmApprovals(month);
    if (!firmId && approvedFirms.length)
      throw Error("Select one of the remaining firms for approval");
    if (
      firmId &&
      (!store.all("SELECT id FROM firms WHERE id=?", firmId).length ||
        approvedFirms.some((row) => row.firmId === firmId))
    )
      throw Error(
        "This firm is unavailable or its payroll is already approved and locked",
      );
    const current = review(month, firmId);
    const employees = current.employees.filter(hasPayrollActivity);
    if (!employees.length)
      throw Error("There are no employees with payroll activity this month");
    if (employees.some((employee) => !employee.calculation))
      throw Error("Assign salary grades to all employees before approval");
    if (
      employees.some(
        (employee) =>
          employee.facts.incompleteDays || employee.facts.pendingDays,
      )
    )
      throw Error("Resolve incomplete attendance before approval");
    if (employees.some((employee) => (employee.calculation?.net ?? 0) < 0))
      throw Error("Review deductions exceeding gross salary before approval");
    const snapshot = parsePayrollSnapshot({ plans: current.plans, employees });
    return { ...snapshot, scope: current.scope };
  }
  function approve(month: string, operator: string, firmId?: string) {
    const ready = readyForApproval(month, firmId);
    const snapshot = { plans: ready.plans, employees: ready.employees };
    const now = new Date().toISOString();
    if (firmId) {
      store.run(
        "INSERT INTO firm_payroll_approvals VALUES(?,?,?,?,?,?)",
        month,
        firmId,
        ready.scope!.name,
        now,
        operator,
        JSON.stringify(snapshot),
      );
    } else {
      store.run(
        "INSERT INTO payroll_approvals VALUES(?,?,?,?)",
        month,
        now,
        operator,
        JSON.stringify(snapshot),
      );
    }
    return review(month, firmId);
  }
  function payableEmployee(month: string, id: string) {
    const current = review(month);
    const employee = current.employees.find((item) => item.id === id);
    const approval = employee && approvalForEmployee(current, employee);
    if (!approval) {
      if (!current.approval && !firmApprovals(month).length)
        throw Error("Approve payroll before recording payments");
      throw Error("Employee is not included in approved payroll");
    }
    if (!employee?.calculation)
      throw Error("Employee is not included in approved payroll");
    if (employee.calculation.net <= 0)
      throw Error("No amount is due for this employee");
    return approval;
  }
  function recordPayment(input: PaymentInput, operator: string) {
    const payment = paymentInputSchema.parse(input);
    const approval = payableEmployee(payment.month, payment.id);
    if (payment.paidDate > dateKey())
      throw Error("Payment date cannot be in the future");
    const values = [
      payment.id,
      payment.paidDate,
      payment.method,
      payment.reference,
      operator,
      new Date().toISOString(),
    ];
    const update =
      " ON CONFLICT(month,id) DO UPDATE SET paidDate=excluded.paidDate,method=excluded.method,reference=excluded.reference,recordedBy=excluded.recordedBy,recordedAt=excluded.recordedAt";
    if (approval.firmId)
      store.run(
        "INSERT INTO firm_payroll_payments VALUES(?,?,?,?,?,?,?,?)" + update,
        payment.month,
        approval.firmId,
        ...values,
      );
    else
      store.run(
        "INSERT INTO payroll_payments VALUES(?,?,?,?,?,?,?)" + update,
        payment.month,
        ...values,
      );
  }
  function clearPayment(month: string, id: string) {
    const approval = payableEmployee(month, id);
    const result = approval.firmId
      ? store.run(
          "DELETE FROM firm_payroll_payments WHERE month=? AND firmId=? AND id=?",
          month,
          approval.firmId,
          id,
        )
      : store.run(
          "DELETE FROM payroll_payments WHERE month=? AND id=?",
          month,
          id,
        );
    if (!result.changes)
      throw Error("No payment is recorded for this employee");
  }
  return {
    savePlan,
    assign,
    adjust,
    setNetOverride,
    review,
    readyForApproval,
    approve,
    recordPayment,
    clearPayment,
  };
}
