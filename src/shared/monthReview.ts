import { offset } from "./domain";

export const REVIEW_FILTERS = [
  "attention",
  "checkOut",
  "breakReturn",
  "excessBreak",
  "late",
  "early",
  "undertime",
  "absent",
  "leave",
  "all",
] as const;

export type ReviewFilter = (typeof REVIEW_FILTERS)[number];
export type ReminderIssue = "checkOut" | "breakReturn";
export type AssistResult<T> = { value: T; source: "local-ai" | "built-in" };

export const REVIEW_LABELS: Record<ReviewFilter, string> = {
  attention: "Needs attention",
  checkOut: "Missing check-outs",
  breakReturn: "Overdue lunch returns",
  excessBreak: "Over break allowance",
  late: "Late arrivals",
  early: "Early leaves",
  undertime: "Undertime",
  absent: "Absences",
  leave: "Approved leave",
  all: "All attendance dates",
};

export type ReviewDay = {
  id: string;
  name: string;
  department: string;
  date: string;
  status: string;
  shiftStart: string;
  shiftEnd: string;
  overnight: boolean;
  arrival: string;
  departure: string;
  inDate: string;
  outDate: string;
  leaveType: string;
  holiday: string;
  late: number;
  early: number;
  undertime: number;
  worked: number;
  overtime: number;
  returnDue: number;
  excessMinutes: number;
  breaks: { seq: number; started: string; finished: string | null }[];
};

export type ReviewRow = ReviewDay & { flags: ReviewFilter[] };

export function reviewFlags(day: ReviewDay, now: Date): ReviewFilter[] {
  const shiftEndDate = day.overnight ? offset(day.date, 1) : day.date;
  const shiftEnd = new Date(shiftEndDate + "T" + day.shiftEnd).getTime();
  const flags: ReviewFilter[] = ["all"];
  if (day.arrival && !day.departure && now.getTime() >= shiftEnd)
    flags.push("checkOut");
  if (day.returnDue > 0 && day.returnDue <= now.getTime())
    flags.push("breakReturn");
  if (flags.includes("checkOut") || flags.includes("breakReturn"))
    flags.push("attention");
  if (day.excessMinutes > 0) flags.push("excessBreak");
  if (day.late > 0) flags.push("late");
  if (day.early > 0) flags.push("early");
  if (day.undertime > 0) flags.push("undertime");
  if (day.status === "Absent") flags.push("absent");
  if (day.leaveType) flags.push("leave");
  return flags;
}

export function monthReview(days: ReviewDay[], now: Date) {
  const counts = Object.fromEntries(
    REVIEW_FILTERS.map((filter) => [filter, 0]),
  ) as Record<ReviewFilter, number>;
  const employees = new Set<string>();
  let attended = 0;
  let worked = 0;
  let overtime = 0;
  const rows = days.map((day): ReviewRow => {
    employees.add(day.id);
    if (day.arrival) attended++;
    if (day.departure) {
      worked += day.worked;
      overtime += day.overtime;
    }
    const flags = reviewFlags(day, now);
    for (const flag of flags) counts[flag]++;
    return { ...day, flags };
  });
  return {
    rows,
    counts,
    employees: employees.size,
    attended,
    worked,
    overtime,
  };
}

export type MonthReview = ReturnType<typeof monthReview>;
