import { z } from "zod";

export const payBases = {
  monthly: "Fixed monthly salary",
  employment: "Monthly salary / employed calendar days",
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
  halfDays: "Per half day",
  shortDays: "Per short-hours day",
  unpaidWorkingDays: "Per unpaid working-day equivalent",
  earlyHours: "Per early departure hour",
  excessBreakHours: "Per excess break hour",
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
  halfDays: number;
  shortDays: number;
  earlyMinutes: number;
  excessBreakMinutes: number;
  unpaidLeaveDays: number;
  paidLeaveDays: number;
  incompleteDays: number;
  pendingDays: number;
};
export type Adjustment = {
  id: string;
  month: string;
  earning: number;
  deduction: number;
  reason: string;
};
export type NetOverride = {
  id: string;
  month: string;
  net: number;
  reason: string;
  waiveAttendanceDeductions?: boolean;
};
export type PayLine = {
  name: string;
  kind: "earning" | "deduction";
  quantity: number;
  rate: number;
  basis: string;
  amount: number;
  waivedAmount?: number;
};
export type PayCalculation = {
  lines: PayLine[];
  gross: number;
  deductions: number;
  net: number;
};

type Ratio = readonly [number, number];

function ratioValue([numerator, denominator]: Ratio) {
  return denominator ? numerator / denominator : 0;
}

// Round non-negative monetary values to the nearest paise with exact integer
// arithmetic, including when a fractional day or hour is exactly half a paise.
function roundedAmount(rate: number, [numerator, denominator]: Ratio) {
  if (!denominator) return 0;
  const product = BigInt(rate) * BigInt(numerator);
  const divisor = BigInt(denominator);
  return Number((2n * product + divisor) / (2n * divisor));
}

export function unpaidWorkingDays(facts: PayrollFacts) {
  return (
    facts.absentDays +
    facts.unpaidLeaveDays +
    facts.shortDays +
    facts.halfDays / 2
  );
}

function baseQuantities(facts: PayrollFacts, calendar = facts) {
  const quantities: Record<SalaryPlan["basis"], Ratio> = {
    monthly: [facts.activeDays ? 1 : 0, 1],
    employment: [facts.activeDays, calendar.calendarDays],
    working: [facts.payableDays * 2, calendar.workingDays * 2],
    calendar: [facts.payableCalendarDays * 2, calendar.calendarDays * 2],
    daily: [facts.payableDays * 2, 2],
    hourly: [facts.workedMinutes, 60],
  };
  return quantities;
}

function componentQuantities(facts: PayrollFacts, base: number) {
  const units: Record<Component["basis"], Ratio> = {
    fixed: [facts.activeDays ? 1 : 0, 1],
    percent: [base, 10_000],
    lateDays: [facts.lateDays, 1],
    lateHours: [facts.lateMinutes, 60],
    absentDays: [facts.absentDays, 1],
    halfDays: [facts.halfDays, 1],
    shortDays: [facts.shortDays, 1],
    unpaidWorkingDays: [unpaidWorkingDays(facts) * 2, 2],
    earlyHours: [facts.earlyMinutes, 60],
    excessBreakHours: [facts.excessBreakMinutes, 60],
    unpaidLeaveDays: [facts.unpaidLeaveDays, 1],
    overtimeHours: [facts.overtimeMinutes, 60],
    workedHours: [facts.workedMinutes, 60],
    paidLeaveDays: [facts.paidLeaveDays, 1],
    payableDays: [facts.payableDays * 2, 2],
  };
  return units;
}

const attendanceDeductionBases = new Set<string>(
  Object.entries(componentBases)
    .filter(([basis]) => basis !== "fixed" && basis !== "percent")
    .map(([, label]) => label),
);

export function isAttendanceDeduction(line: Pick<PayLine, "kind" | "basis">) {
  return line.kind === "deduction" && attendanceDeductionBases.has(line.basis);
}

export function calculatePay(
  plan: SalaryPlan,
  assignment: SalaryAssignment,
  facts: PayrollFacts,
  adjustment?: Adjustment,
  netOverride?: NetOverride,
): PayCalculation {
  const rate = assignment.rate ?? plan.rate;
  const quantity = baseQuantities(facts)[plan.basis];
  const base = roundedAmount(rate, quantity);
  const lines: PayLine[] = [
    {
      name: "Base salary",
      kind: "earning",
      quantity: ratioValue(quantity),
      rate,
      basis: payBases[plan.basis],
      amount: base,
    },
  ];
  const units = componentQuantities(facts, base);
  for (const component of plan.components) {
    const unitsUsed = units[component.basis];
    const line: PayLine = {
      name: component.name,
      kind: component.kind,
      basis: componentBases[component.basis],
      rate: component.rate,
      quantity:
        component.basis === "percent" ? base / 100 : ratioValue(unitsUsed),
      amount: roundedAmount(component.rate, unitsUsed),
    };
    if (
      netOverride?.waiveAttendanceDeductions &&
      isAttendanceDeduction(line) &&
      line.amount
    ) {
      line.waivedAmount = line.amount;
      line.amount = 0;
    }
    lines.push(line);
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
  let gross = lines
    .filter((item) => item.kind === "earning")
    .reduce((sum, item) => sum + item.amount, 0);
  let deductions = lines
    .filter((item) => item.kind === "deduction")
    .reduce((sum, item) => sum + item.amount, 0);
  if (netOverride) {
    const difference = netOverride.net - (gross - deductions);
    if (difference) {
      const amount = Math.abs(difference);
      lines.push({
        name: "Final pay adjustment · " + netOverride.reason,
        kind: difference > 0 ? "earning" : "deduction",
        basis: "Final net salary override",
        rate: amount,
        quantity: 1,
        amount,
      });
      if (difference > 0) gross += amount;
      else deductions += amount;
    }
  }
  return { lines, gross, deductions, net: gross - deductions };
}
export type PayrollDayFacts = {
  date: string;
  status: string;
  facts: PayrollFacts;
};

export type DailyPayItem = Pick<PayLine, "name" | "kind" | "amount">;

export type PayAllocation = {
  base: number;
  items: DailyPayItem[];
};

export type DailyPayBreakdown = {
  days: (PayAllocation & { date: string; status: string })[];
  monthly: PayAllocation;
};

export function allocationTotals(allocation: PayAllocation) {
  const additions = allocation.items
    .filter((item) => item.kind === "earning")
    .reduce((sum, item) => sum + item.amount, 0);
  const deductions = allocation.items
    .filter((item) => item.kind === "deduction")
    .reduce((sum, item) => sum + item.amount, 0);
  return {
    additions,
    deductions,
    net: allocation.base + additions - deductions,
  };
}

export function breakdownMatches(
  calculation: PayCalculation,
  breakdown: DailyPayBreakdown,
) {
  const totals = [...breakdown.days, breakdown.monthly].reduce(
    (sum, row) => {
      const { additions, deductions } = allocationTotals(row);
      return {
        gross: sum.gross + row.base + additions,
        deductions: sum.deductions + deductions,
      };
    },
    { gross: 0, deductions: 0 },
  );
  return (
    totals.gross === calculation.gross &&
    totals.deductions === calculation.deductions
  );
}

// Allocate rounded cumulative amounts so paise rounding reconciles exactly with the
// monthly calculation instead of independently rounding each date.
function distribute(rate: number, quantities: Ratio[]) {
  let cumulative = 0;
  let rounded = 0;
  return quantities.map(([numerator, denominator]) => {
    cumulative += numerator;
    const next = roundedAmount(rate, [cumulative, denominator]);
    const amount = next - rounded;
    rounded = next;
    return amount;
  });
}

export function calculateDailyPay(
  plan: SalaryPlan,
  facts: PayrollFacts,
  calendar: PayrollDayFacts[],
  calculation: PayCalculation,
): DailyPayBreakdown {
  const baseLine = calculation.lines[0];
  const baseAmounts = distribute(
    baseLine.rate,
    calendar.map(({ facts: day }) =>
      plan.basis === "monthly"
        ? [day.activeDays, facts.calendarDays]
        : baseQuantities(day, facts)[plan.basis],
    ),
  );
  const days = calendar.map(({ date, status }, index) => ({
    date,
    status,
    base: baseAmounts[index],
    items: [] as DailyPayItem[],
  }));
  const monthly: PayAllocation = {
    base:
      baseLine.amount - baseAmounts.reduce((sum, amount) => sum + amount, 0),
    items: [],
  };
  if (monthly.base < 0 || (plan.basis !== "monthly" && monthly.base !== 0))
    throw Error("Daily base salary does not reconcile");

  for (const [index, line] of calculation.lines.slice(1).entries()) {
    const component = plan.components[index];
    const amounts =
      !component || component.basis === "fixed" || line.waivedAmount
        ? []
        : distribute(
            line.rate,
            calendar.map(
              ({ facts: day }, dayIndex) =>
                componentQuantities(day, baseAmounts[dayIndex])[
                  component.basis
                ],
            ),
          );
    let unallocated = line.amount;
    for (const [dayIndex, amount] of amounts.entries()) {
      if (!amount) continue;
      days[dayIndex].items.push({ name: line.name, kind: line.kind, amount });
      unallocated -= amount;
    }
    // A fixed monthly rule or undated adjustment stays at month level. A
    // percentage may also apply to the unallocated portion of a fixed base.
    if (
      unallocated < 0 ||
      (component &&
        component.basis !== "fixed" &&
        component.basis !== "percent" &&
        unallocated !== 0)
    )
      throw Error("Daily salary rule does not reconcile");
    if (unallocated)
      monthly.items.push({
        name: line.name,
        kind: line.kind,
        amount: unallocated,
      });
  }
  const result = { days, monthly };
  if (!breakdownMatches(calculation, result))
    throw Error("Daily salary does not reconcile");
  return result;
}

export type PayrollEmployee = {
  id: string;
  name: string;
  department: string;
  firm?: string;
  firmId?: string;
  approval?: PayrollApproval;
  active: number;
  assignment?: SalaryAssignment;
  facts: PayrollFacts;
  calculation?: PayCalculation;
  dailyBreakdown?: DailyPayBreakdown;
  dailyBreakdownReconstructed?: boolean;
  adjustment?: Adjustment;
  netOverride?: NetOverride;
  payment?: PayrollPayment;
};
export const paymentMethods = [
  "Bank transfer",
  "Cash",
  "Cheque",
  "Other",
] as const;
export const paymentInputSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  month: monthSchema,
  paidDate: z.iso.date(),
  method: z.enum(paymentMethods),
  reference: z.string().trim().max(100),
});
export type PaymentInput = z.infer<typeof paymentInputSchema>;
export type PayrollPayment = PaymentInput & {
  recordedBy: string;
  recordedAt: string;
};
export type PayrollApproval = {
  month: string;
  approvedAt: string;
  approvedBy: string;
  firmId?: string;
  firmName?: string;
};
export const LEGACY_PAYROLL_FIRM = "legacy-payroll";
export type PayrollFirmScope = {
  id: string;
  name: string;
  approval?: PayrollApproval;
  plans?: SalaryPlan[];
  employeeCount: number;
  unassigned: number;
  incomplete: number;
  pending: number;
  negative: number;
};
export type PayrollReview = {
  plans: SalaryPlan[];
  employees: PayrollEmployee[];
  approval?: PayrollApproval;
  scope?: { id: string; name: string };
  firmScopes?: PayrollFirmScope[];
};
export function approvalForEmployee(
  report: PayrollReview,
  employee: PayrollEmployee,
) {
  return employee.approval ?? report.approval;
}
export function paymentStatus(employee: PayrollEmployee, approved: boolean) {
  if (!approved && !employee.approval) return "Draft";
  if (employee.calculation?.net === 0) return "No amount due";
  return employee.payment ? "Paid" : "Unpaid";
}

// An adjustment can be part of a final settlement even after employment ends.
export function hasPayrollActivity(employee: PayrollEmployee) {
  return (
    employee.facts.activeDays > 0 ||
    Boolean(
      employee.adjustment?.earning ||
      employee.adjustment?.deduction ||
      employee.netOverride,
    )
  );
}
