import {
  paymentStatus,
  approvalForEmployee,
  type PayrollEmployee,
  type PayrollReview,
} from "./payroll";

export type SlipField = [label: string, value: string | number];

const rupees = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    paise / 100,
  );

export function makeSalarySlip(
  month: string,
  report: PayrollReview,
  employee: PayrollEmployee,
) {
  const c = employee.calculation;
  if (!c) throw Error("Assign a salary grade before generating a salary slip");
  const approval = approvalForEmployee(report, employee);
  const status = approval ? "Approved salary slip" : "Draft salary calculation";
  const facts = employee.facts;
  const metadata: SlipField[] = [
    ["Employee", employee.name],
    ["Employee ID", employee.id],
    ["Department", employee.department || "—"],
    ["Salary grade", employee.assignment?.grade || "—"],
    ["Payroll month", month],
    ["Payment status", paymentStatus(employee, !!approval)],
    ["Approved by", approval?.approvedBy || "Pending approval"],
    [
      "Approved at",
      approval?.approvedAt
        ? new Date(approval.approvedAt).toLocaleString("en-IN")
        : "—",
    ],
    ...(employee.payment
      ? ([
          ["Payment date", employee.payment.paidDate],
          ["Payment method", employee.payment.method],
          ["Payment reference", employee.payment.reference || "—"],
        ] as SlipField[])
      : []),
  ];
  const attendance: SlipField[] = [
    ["Scheduled working days", facts.workingDays],
    ["Payable working days", facts.payableDays],
    ["Paid leave days", facts.paidLeaveDays],
    ["Unpaid leave days", facts.unpaidLeaveDays],
    ["Overtime hours", (facts.overtimeMinutes / 60).toFixed(2)],
  ];
  return {
    firm: employee.firm || "Firm not recorded",
    status,
    subtitle: month + " · " + employee.name,
    metadata,
    attendance,
    lines: c.lines.map((line) => ({
      name: line.name,
      type: line.waivedAmount
        ? "Waived deduction"
        : line.kind === "earning"
          ? "Earning"
          : "Deduction",
      basis: line.basis,
      amount: line.waivedAmount
        ? rupees(0) + " (" + rupees(line.waivedAmount) + " waived)"
        : (line.kind === "deduction" ? "−" : "") + rupees(line.amount),
    })),
    totals: [
      ["Gross earnings", rupees(c.gross)],
      ["Total deductions", rupees(c.deductions)],
      ["Net salary", rupees(c.net)],
    ] as SlipField[],
    draftNotice: approval
      ? undefined
      : "Draft calculation. Payroll has not been approved and amounts may change.",
    footer: "Generated from Clockdesk local payroll records.",
  };
}

export type SalarySlipDocument = ReturnType<typeof makeSalarySlip>;
