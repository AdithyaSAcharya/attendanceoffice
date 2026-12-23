import type { LeaveRange } from "../shared/domain";

export type Employee = {
  id: string;
  name: string;
  department: string;
  firmId: string;
  firm: string;
  shift: string;
  phone: string;
  joined: string;
  active: number;
  enrolled: number;
  start: string;
  end: string;
  off: string;
};

export type LeaveBooking = {
  id: string;
  day: string;
  kind: LeaveRange["kind"];
  reason: string;
};

export type LeaveAllowance = {
  id: string;
  year: string;
  amount: number;
};

export type EmployeeData = {
  people: Employee[];
  leaves: LeaveBooking[];
  allowances: LeaveAllowance[];
};

export type AttendanceDay = {
  date: string;
  status: string;
  arrival: string;
  departure: string;
  inDate: string;
  outDate: string;
  worked: number;
  overtime: number;
  late: number;
  early: number;
  undertime: number;
  scheduledMinutes: number;
  breakMinutes: number;
  excessMinutes: number;
  breaks: { seq: number; started: string; finished: string | null }[];
  leaveType: string;
  holiday: string;
};

export function employeeMatches(employee: Employee, search: string) {
  return [employee.name, employee.id, employee.department, employee.firm]
    .join(" ")
    .toLowerCase()
    .includes(search.trim().toLowerCase());
}

export function leaveBalance(data: EmployeeData, id: string, year: string) {
  const allowance =
    data.allowances.find((item) => item.year === year && item.id === id)
      ?.amount ?? 0;
  const used = data.leaves.filter(
    (item) =>
      item.id === id && item.day.startsWith(year) && item.kind !== "Unpaid",
  ).length;
  return { allowance, used, remaining: allowance - used };
}
