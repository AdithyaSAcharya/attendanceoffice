import { z } from "zod";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  name = z.string().trim().min(1).max(80),
  time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  day = z.iso.date(),
  password = z.string().min(12).max(128);
export const request = z.discriminatedUnion("op", [
  z.object({ op: z.enum(["status", "lock", "backup", "restore", "review"]) }),
  z.object({ op: z.enum(["setup", "login"]), operator: name, password }),
  z.object({
    op: z.literal("scan"),
    direction: z.enum(["In", "Out"]),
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
  }),
  z.object({
    op: z.literal("manual"),
    reason: name,
    id,
    direction: z.enum(["In", "Out"]),
  }),
  z.object({ op: z.literal("password"), current: password, password }),
  z.object({ op: z.literal("deleteDepartment"), name }),
  z.object({ op: z.literal("deleteShift"), name }),
  z.object({ op: z.literal("enroll"), id }),
  z.object({ op: z.enum(["archive", "activate", "remove"]), id }),
  z.object({ op: z.literal("department"), name }),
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
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
export function totals({
  arrival,
  departure,
  start,
  end,
  rest,
}: {
  arrival?: string;
  departure?: string;
  start: string;
  end: string;
  rest: number;
}) {
  const a = minutes(arrival || start),
    b = minutes(departure || end),
    worked = departure ? b - a : 0;
  return {
    worked,
    late: rest ? 0 : Math.max(0, a - minutes(start)),
    early: rest || !departure ? 0 : Math.max(0, minutes(end) - b),
    overtime: rest ? worked : Math.min(worked, Math.max(0, b - minutes(end))),
  };
}
export function punch(
  direction: string,
  old: { arrival: string; departure?: string } | undefined,
  now: string,
) {
  if (direction === "In") {
    if (old) throw Error("Already checked in today");
    return [now, null];
  }
  if (!old || old.departure || now <= old.arrival)
    throw Error("No earlier open check-in today");
  return [old.arrival, now];
}
