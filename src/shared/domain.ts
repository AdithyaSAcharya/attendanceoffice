import { z } from "zod";
import {
  monthSchema,
  moneySchema,
  salaryPlanSchema,
  paymentInputSchema,
} from "./payroll";
import { personalPatchSchema } from "./personal";
import { virtualIdFieldsSchema } from "./virtualId";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  name = z.string().trim().min(1).max(80),
  time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  day = z.iso.date(),
  password = z.string().min(12).max(128);
export const LEAVE_KINDS = ["Annual", "Sick", "Casual", "Unpaid"] as const;
const leaveRange = { id, day, until: day, kind: z.enum(LEAVE_KINDS) };
const monthScope = {
  month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/),
  department: name.optional(),
};
export const assistantRequest = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("draftReminder"),
    id,
    day,
    issue: z.enum(["checkOut", "breakReturn"]),
  }),
  z.object({ op: z.literal("summarizeMonth"), ...monthScope }),
  z.object({
    op: z.literal("findRecords"),
    question: z.string().trim().min(1).max(180),
  }),
]);
export type AssistantRequest = z.infer<typeof assistantRequest>;
export type MonthScope = {
  month: string;
  department?: string;
};
export const request = z.discriminatedUnion("op", [
  z.object({ op: z.literal("virtualIds"), id: id.optional() }),
  z.object({
    op: z.literal("virtualIdSave"),
    id,
    fields: virtualIdFieldsSchema,
  }),
  z.object({ op: z.literal("virtualIdPhoto"), id }),
  z.object({ op: z.literal("virtualIdRemovePhoto"), id }),
  z.object({ op: z.literal("personalSummary"), id }),
  z.object({ op: z.literal("personalSave"), id, patch: personalPatchSchema }),
  z.object({
    op: z.literal("payrollReview"),
    month: monthSchema,
    firmId: id.optional(),
  }),
  z.object({
    op: z.enum([
      "payrollApprove",
      "payrollExcel",
      "payrollPaymentExport",
      "payrollAccountingExport",
    ]),
    month: monthSchema,
    firmId: id.optional(),
  }),
  z.object({ op: z.literal("payrollSlip"), month: monthSchema, id }),
  z.object({
    op: z.literal("payrollRecordPayment"),
    payment: paymentInputSchema,
  }),
  z.object({
    op: z.literal("payrollClearPayment"),
    month: monthSchema,
    id,
    reason: name,
  }),
  z.object({ op: z.literal("salaryPlan"), plan: salaryPlanSchema }),
  z.object({
    op: z.literal("salaryAssign"),
    id,
    effective: monthSchema,
    grade: name,
    rate: moneySchema.nullable(),
  }),
  z.object({
    op: z.literal("salaryNetOverride"),
    id,
    month: monthSchema,
    net: moneySchema.nullable(),
    waiveAttendanceDeductions: z.boolean().optional(),
    reason: name,
  }),
  z.object({
    op: z.literal("salaryAdjust"),
    id,
    month: monthSchema,
    earning: moneySchema,
    deduction: moneySchema,
    reason: z.string().trim().max(80),
  }),
  z.object({
    op: z.enum([
      "status",
      "lock",
      "backup",
      "external",
      "disconnect",
      "restore",
      "review",
    ]),
  }),
  z.object({ op: z.enum(["setup", "login"]), operator: name, password }),
  z.object({
    op: z.literal("scan"),
    direction: z.enum(["In", "Out", "Lunch out", "Lunch in"]),
    sample: id.optional(),
  }),
  z.object({
    op: z.literal("employee"),
    id,
    name,
    editing: z.boolean().optional(),
    joined: day.optional(),
    phone: z.union([z.literal(""), z.string().regex(/^\d{8,15}$/)]),
    department: name,
    shift: name,
    firmId: id.optional(),
  }),
  z.object({
    op: z.literal("manual"),
    expectedDay: day.optional(),
    reason: name,
    id,
    direction: z.enum(["In", "Out", "Lunch out", "Lunch in"]),
  }),
  z.object({
    op: z.literal("rules"),
    minimum: z.int().min(0).max(1439).optional(),
    allowance: z.int().min(1).max(1439).optional(),
    half: z.int().min(1).max(1439),
    full: z.int().min(2).max(1439),
    grace: z.int().min(0).max(120),
  }),
  z.object({
    op: z.literal("allowance"),
    id,
    year: z.string().regex(/^20[0-9]{2}$/),
    amount: z.int().min(0).max(366),
  }),
  z.object({ op: z.literal("leave"), ...leaveRange, reason: name }),
  z.object({ op: z.literal("leavePreview"), ...leaveRange }),
  z.object({ op: z.literal("monthReview"), ...monthScope }),
  z.object({
    op: z.literal("copyDraft"),
    text: z.string().trim().min(1).max(500),
  }),
  z.object({ op: z.literal("cancelLeave"), id, day, reason: name }),
  z.object({
    op: z.literal("lunch"),
    seq: z.int().positive().optional(),
    id,
    day,
    started: z.union([
      z.iso
        .datetime({ local: true })
        .refine((v) => v.length === 16 || v.length === 19),
      z.literal(""),
    ]),
    finished: z.union([
      z.iso
        .datetime({ local: true })
        .refine((v) => v.length === 16 || v.length === 19),
      z.literal(""),
    ]),
    reason: name,
  }),
  z.object({ op: z.literal("password"), current: password, password }),
  z.object({ op: z.literal("deleteDepartment"), name }),
  z.object({ op: z.literal("deleteShift"), name }),
  z.object({ op: z.literal("enroll"), id }),
  z.object({ op: z.enum(["archive", "activate", "remove"]), id }),
  z.object({ op: z.literal("department"), name }),
  z.object({ op: z.literal("firm"), id: id.optional(), name }),
  z.object({ op: z.literal("deleteFirm"), id }),
  z.object({
    op: z.literal("shift"),
    name,
    start: time,
    end: time,
    off: z.string().regex(/^([0-6](,[0-6])*)?$/),
  }),
  z.object({ op: z.literal("holiday"), day, name: z.string().trim().max(80) }),
  z.object({
    op: z.literal("correct"),
    inDate: day.optional(),
    outDate: day.optional(),
    day,
    id,
    arrival: time,
    departure: z.union([time, z.literal("")]),
    reason: name,
  }),
  z.object({
    op: z.literal("message"),
    id,
    message: z.string().trim().min(1).max(500),
  }),
  z.object({
    op: z.enum(["report", "xlsx", "csv"]),
    day,
    department: name.optional(),
    employee: id.optional(),
    period: z.enum(["Daily", "Weekly", "Monthly"]),
  }),
]);
export type Request = z.infer<typeof request>;
export type LeaveRange = Omit<Extract<Request, { op: "leavePreview" }>, "op">;
export type LeavePreview = {
  dates: string[];
  skipped: number;
  charge: number;
  remaining: number;
};
export function formatOverdueMinutes(minutes: number) {
  const total = Math.max(0, Math.floor(minutes));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const remainder = total % 60;
  if (days) return days + "d " + hours + "h " + remainder + "m";
  if (hours) return hours + "h " + remainder + "m";
  return remainder + " min";
}

export function dateKey(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function days(day: string, period: string) {
  const d = new Date(day + "T12:00:00");
  if (period === "Weekly") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (period === "Monthly") d.setDate(1);
  const month = d.getMonth(),
    out = [];
  do {
    out.push(dateKey(d));
    d.setDate(d.getDate() + 1);
  } while (
    period === "Monthly"
      ? d.getMonth() === month
      : out.length < (period === "Weekly" ? 7 : 1)
  );
  return out;
}
export const minutes = (s: string) =>
  Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
export function offset(day: string, n: number) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + n);
  return dateKey(d);
}
export function totals({
  arrival,
  departure,
  start,
  end,
  rest,
  day,
  inDate,
  outDate,
}: {
  arrival?: string;
  departure?: string;
  start: string;
  end: string;
  rest: number;
  day?: string;
  inDate?: string;
  outDate?: string;
}) {
  const night = end < start;
  const a =
    minutes(arrival || start) + (inDate && day && inDate > day ? 1440 : 0);
  const b =
    minutes(departure || end) +
    ((
      outDate && day
        ? outDate > day
        : night && departure && arrival && departure < arrival
    )
      ? 1440
      : 0);
  const close = minutes(end) + (night ? 1440 : 0);
  const worked = departure ? b - a : 0;
  return {
    worked,
    late: rest ? 0 : Math.max(0, a - minutes(start)),
    early: rest || !departure ? 0 : Math.max(0, close - b),
    overtime: rest ? worked : Math.min(worked, Math.max(0, b - close)),
  };
}
export function punch(
  direction: string,
  old: { arrival: string; departure?: string } | undefined,
  now: string,
  laterDate = false,
) {
  if (direction === "In") {
    if (old)
      throw Error(
        "Already checked in. Use Lunch out for a break or Check out to finish.",
      );
    return [now, null];
  }
  if (!old || old.departure || (!laterDate && now <= old.arrival))
    throw Error("Check in first, then check out in a later clock minute.");
  return [old.arrival, now];
}

export const codes: Record<string, string> = {
  P: "Present",
  "P-LA": "Present · late arrival",
  "P-EL": "Present · early leave",
  "P-LA-EL": "Present · late arrival and early leave",
  A: "Absent",
  L: "Leave",
  H: "Holiday",
  WO: "Weekly off",
  HD: "Half day",
  S: "Short hours",
  O: "Open shift",
  "…": "Pending",
};
export function register(rows: any[], day: string) {
  const dates = days(day, "Monthly");
  return [...new Set(rows.map((r) => r.id))].map((id) => {
    const entries = new Map(
      rows.filter((r) => r.id === id).map((r) => [r.date, r]),
    );
    return [
      id,
      [...entries.values()].at(-1).name,
      ...dates.map((d) => entries.get(d)?.code || ""),
    ];
  });
}
