import { z } from "zod";

export const payBases = {
  monthly: "Fixed monthly salary",
  working: "Monthly salary / scheduled working days",
  calendar: "Monthly salary / calendar days",
  daily: "Per payable working day",
  hourly: "Per completed work hour",
} as const;

export const componentBases = {
  fixed: "Fixed amount",
  percent: "% of calculated base salary",
  lateDays: "Per late arrival",
  lateHours: "Per late hour",
  absentDays: "Per absent day",
  unpaidLeaveDays: "Per unpaid leave day",
  overtimeHours: "Per overtime hour",
  workedHours: "Per completed work hour",
  paidLeaveDays: "Per paid leave day",
  payableDays: "Per payable working day",
} as const;

export const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const moneySchema = z.int().min(0).max(100_000_000_00);
const ruleName = z.string().trim().min(1).max(80);
export const componentSchema = z
  .object({
    name: ruleName,
    kind: z.enum(["earning", "deduction"]),
    basis: z.enum(Object.keys(componentBases) as [keyof typeof componentBases]),
    rate: moneySchema,
  })
  .refine((item) => item.basis !== "percent" || item.rate <= 100_000, {
    message: "Percentage must be between 0 and 1000",
  });
export const salaryPlanSchema = z.object({
  grade: ruleName,
  effective: monthSchema,
  basis: z.enum(Object.keys(payBases) as [keyof typeof payBases]),
  rate: moneySchema,
  components: z.array(componentSchema).max(30),
});
export type SalaryPlan = z.infer<typeof salaryPlanSchema>;
export type Component = z.infer<typeof componentSchema>;
export type SalaryAssignment = {
  id: string;
  grade: string;
  effective: string;
  rate: number | null;
};
export type PayrollFacts = {
  calendarDays: number;
  workingDays: number;
  activeDays: number;
  payableDays: number;
  payableCalendarDays: number;
  workedMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
  lateDays: number;
  absentDays: number;
  unpaidLeaveDays: number;
  paidLeaveDays: number;
  incompleteDays: number;
};
export type Adjustment = {
  id: string;
  month: string;
  earning: number;
  deduction: number;
  reason: string;
};
export type PayLine = {
  name: string;
  kind: "earning" | "deduction";
  quantity: number;
  rate: number;
  basis: string;
  amount: number;
};
export type PayCalculation = {
  lines: PayLine[];
  gross: number;
  deductions: number;
  net: number;
};

export function calculatePay(
  plan: SalaryPlan,
  assignment: SalaryAssignment,
  facts: PayrollFacts,
  adjustment?: Adjustment,
): PayCalculation {
  const rate = assignment.rate ?? plan.rate;
  const quantities = {
    monthly: facts.activeDays ? 1 : 0,
    working: facts.workingDays ? facts.payableDays / facts.workingDays : 0,
    calendar: facts.calendarDays
      ? facts.payableCalendarDays / facts.calendarDays
      : 0,
    daily: facts.payableDays,
    hourly: facts.workedMinutes / 60,
  };
  const quantity = quantities[plan.basis];
  const base = Math.round(rate * quantity);
  const lines: PayLine[] = [
    {
      name: "Base salary",
      kind: "earning",
      quantity,
      rate,
      basis: payBases[plan.basis],
      amount: base,
    },
  ];
  const units = {
    fixed: facts.activeDays ? 1 : 0,
    percent: base / 10_000,
    lateDays: facts.lateDays,
    lateHours: facts.lateMinutes / 60,
    absentDays: facts.absentDays,
    unpaidLeaveDays: facts.unpaidLeaveDays,
    overtimeHours: facts.overtimeMinutes / 60,
    workedHours: facts.workedMinutes / 60,
    paidLeaveDays: facts.paidLeaveDays,
    payableDays: facts.payableDays,
  };
  for (const component of plan.components) {
    const unitsUsed = units[component.basis];
    lines.push({
      name: component.name,
      kind: component.kind,
      basis: componentBases[component.basis],
      rate: component.rate,
      quantity: component.basis === "percent" ? base / 100 : unitsUsed,
      amount: Math.round(component.rate * unitsUsed),
    });
  }
  if (adjustment) {
    for (const kind of ["earning", "deduction"] as const) {
      if (!adjustment[kind]) continue;
      lines.push({
        name: adjustment.reason,
        kind,
        basis: "Individual monthly adjustment",
        rate: adjustment[kind],
        quantity: 1,
        amount: adjustment[kind],
      });
    }
  }
  const gross = lines
    .filter((item) => item.kind === "earning")
    .reduce((sum, item) => sum + item.amount, 0);
  const deductions = lines
    .filter((item) => item.kind === "deduction")
    .reduce((sum, item) => sum + item.amount, 0);
  return { lines, gross, deductions, net: gross - deductions };
}
export type PayrollEmployee = {
  id: string;
  name: string;
  active: number;
  assignment?: SalaryAssignment;
  facts: PayrollFacts;
  calculation?: PayCalculation;
  adjustment?: Adjustment;
};
export type PayrollReview = {
  plans: SalaryPlan[];
  employees: PayrollEmployee[];
};
