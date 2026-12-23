import { z } from "zod";
import {
  salaryPlanSchema,
  breakdownMatches,
  monthSchema,
  type PayrollReview,
} from "../shared/payroll";

const count = z.number().int().nonnegative();
const quantity = z.number().nonnegative();
const money = z.number().int().nonnegative();
const facts = z.object({
  calendarDays: count,
  workingDays: count,
  activeDays: count,
  payableDays: quantity,
  payableCalendarDays: quantity,
  workedMinutes: count,
  overtimeMinutes: count,
  lateMinutes: count,
  lateDays: count,
  absentDays: count,
  halfDays: count,
  shortDays: count,
  earlyMinutes: count,
  excessBreakMinutes: count,
  unpaidLeaveDays: count,
  paidLeaveDays: count,
  incompleteDays: count,
  pendingDays: count,
});
const calculation = z
  .object({
    lines: z
      .array(
        z
          .object({
            name: z.string(),
            kind: z.enum(["earning", "deduction"]),
            quantity,
            rate: money,
            basis: z.string(),
            amount: money,
            waivedAmount: money.optional(),
          })
          .refine(
            (line) =>
              line.waivedAmount === undefined ||
              (line.kind === "deduction" &&
                line.amount === 0 &&
                line.waivedAmount > 0),
          ),
      )
      .min(1),
    gross: money,
    deductions: money,
    net: z.number().int().nonnegative(),
  })
  .refine(
    (value) =>
      value.gross ===
        value.lines
          .filter((line) => line.kind === "earning")
          .reduce((sum, line) => sum + line.amount, 0) &&
      value.deductions ===
        value.lines
          .filter((line) => line.kind === "deduction")
          .reduce((sum, line) => sum + line.amount, 0) &&
      value.net === value.gross - value.deductions,
  );
const allocation = z.object({
  base: money,
  items: z.array(
    z.object({
      name: z.string(),
      kind: z.enum(["earning", "deduction"]),
      amount: money,
    }),
  ),
});
const dailyBreakdown = z.object({
  days: z
    .array(allocation.extend({ date: z.iso.date(), status: z.string() }))
    .max(31)
    .refine((rows) =>
      rows.every((row, index) => !index || rows[index - 1].date < row.date),
    ),
  monthly: allocation,
});
const employee = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  department: z.string(),
  firm: z.string().optional(),
  firmId: z.string().optional(),
  active: z.number().int().min(0).max(1),
  assignment: z.object({
    id: z.string(),
    grade: z.string(),
    effective: monthSchema,
    rate: money.nullable(),
  }),
  facts,
  calculation,
  dailyBreakdown: dailyBreakdown.optional(),
  netOverride: z
    .object({
      id: z.string(),
      month: monthSchema,
      net: money,
      reason: z.string(),
      waiveAttendanceDeductions: z.boolean().optional(),
    })
    .optional(),
  adjustment: z
    .object({
      id: z.string(),
      month: monthSchema,
      earning: money,
      deduction: money,
      reason: z.string(),
    })
    .optional(),
});
const snapshot = z
  .object({
    plans: z.array(salaryPlanSchema),
    employees: z.array(employee).min(1),
  })
  .refine(
    (value) =>
      new Set(value.employees.map((item) => item.id)).size ===
        value.employees.length &&
      value.employees.every(
        (item) =>
          item.id === item.assignment.id &&
          value.plans.some((plan) => plan.grade === item.assignment.grade) &&
          (!item.dailyBreakdown ||
            breakdownMatches(item.calculation, item.dailyBreakdown)) &&
          (!item.netOverride ||
            (item.netOverride.id === item.id &&
              item.netOverride.net === item.calculation.net)),
      ),
  );

export function parsePayrollSnapshot(input: unknown): PayrollReview {
  return snapshot.parse(input);
}
