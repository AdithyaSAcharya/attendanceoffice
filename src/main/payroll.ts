import {
  calculatePay,
  salaryPlanSchema,
  type Adjustment,
  type PayrollReview,
  type SalaryAssignment,
  type SalaryPlan,
} from "../shared/payroll";
import type { open } from "./store";

type Store = ReturnType<typeof open>;
export function payrollStore(
  store: Pick<Store, "all" | "run" | "roster" | "payrollFacts">,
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
  function savePlan(plan: SalaryPlan) {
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
  function review(month: string): PayrollReview {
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
    const facts = store.payrollFacts(month);
    const employees = store.roster().map((employee) => {
      const assignment = assignments.get(employee.id);
      const plan = assignment && byGrade.get(assignment.grade);
      const adjustment = adjustments.get(employee.id);
      const attendance = facts.get(employee.id)!;
      return {
        id: employee.id,
        name: employee.name,
        active: employee.active,
        assignment,
        facts: attendance,
        adjustment,
        calculation:
          plan && assignment
            ? calculatePay(plan, assignment, attendance, adjustment)
            : undefined,
      };
    });
    return { plans, employees };
  }
  return { savePlan, assign, adjust, review };
}
