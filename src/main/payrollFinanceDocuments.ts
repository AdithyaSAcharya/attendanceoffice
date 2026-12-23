import Excel from "exceljs";
import { dateKey, days } from "../shared/domain";
import {
  approvalForEmployee,
  paymentStatus,
  type PayrollEmployee,
  type PayrollReview,
} from "../shared/payroll";
import type { PersonalPatch } from "../shared/personal";

const money = (paise: number) => paise / 100;
const firm = (row: PayrollEmployee) => row.firm || "Firm not recorded";

function sheet(
  workbook: Excel.Workbook,
  name: string,
  headers: string[],
  widths: number[],
  moneyColumns: number[] = [],
) {
  const result = workbook.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  result.addRow(headers);
  result.columns = widths.map((width) => ({ width }));
  const header = result.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF14534E" },
    };
  });
  for (const column of moneyColumns)
    result.getColumn(column).numFmt = "#,##0.00";
  result.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length },
  };
  return result;
}

export function approvedPayrollRows(report: PayrollReview) {
  const rows = report.employees.filter(
    (row) => approvalForEmployee(report, row) && row.calculation,
  );
  if (!rows.length)
    throw Error("Approve a firm payroll before exporting financial records");
  return rows;
}

export function payrollPaymentWorkbook(
  month: string,
  report: PayrollReview,
  bankDetails: (id: string) => PersonalPatch,
) {
  const rows = approvedPayrollRows(report);
  const workbook = new Excel.Workbook();
  workbook.creator = "Clockdesk";
  const notes = workbook.addWorksheet("Read me");
  notes.addRows([
    [
      "Payroll payment export",
      month,
      report.scope?.name || "All approved firms",
    ],
    [
      "Contents",
      "Approved salary records only. Payment register includes paid and unpaid salaries.",
    ],
    [
      "Bank transfer queue",
      "Unpaid positive salaries with bank details recorded at export time. Review details before making transfers.",
    ],
    [
      "Missing bank details",
      "Unpaid salaries requiring bank account or IFSC information.",
    ],
    ["Export date", dateKey()],
  ]);
  notes.columns = [{ width: 29 }, { width: 100 }, { width: 30 }];
  const register = sheet(
    workbook,
    "Payment register",
    [
      "Firm",
      "Employee ID",
      "Employee",
      "Net payable (INR)",
      "Paid (INR)",
      "Outstanding (INR)",
      "Status",
      "Paid date",
      "Method",
      "Reference",
      "Recorded by",
      "Approved by",
    ],
    [25, 17, 27, 20, 18, 22, 17, 17, 20, 26, 23, 23],
    [4, 5, 6],
  );
  const queue = sheet(
    workbook,
    "Bank transfer queue",
    [
      "Firm",
      "Employee ID",
      "Beneficiary",
      "Account number",
      "IFSC",
      "Bank",
      "Branch",
      "Amount (INR)",
    ],
    [25, 17, 27, 30, 18, 25, 25, 20],
    [8],
  );
  const missing = sheet(
    workbook,
    "Missing bank details",
    ["Firm", "Employee ID", "Employee", "Amount (INR)", "Missing details"],
    [25, 17, 27, 20, 30],
    [4],
  );
  queue.getColumn(4).numFmt = "@";
  queue.getColumn(5).numFmt = "@";
  let total = 0,
    paid = 0,
    outstanding = 0;
  for (const row of rows) {
    const net = row.calculation!.net;
    const paidAmount = row.payment ? net : 0;
    const due = net - paidAmount;
    total += net;
    paid += paidAmount;
    outstanding += due;
    register.addRow([
      firm(row),
      row.id,
      row.name,
      money(net),
      money(paidAmount),
      money(due),
      paymentStatus(row, true),
      row.payment?.paidDate || "",
      row.payment?.method || "",
      row.payment?.reference || "",
      row.payment?.recordedBy || "",
      approvalForEmployee(report, row)?.approvedBy || "",
    ]);
    if (!due) continue;
    const bank = bankDetails(row.id);
    const errors = [
      !bank.bankAccount && "Account number",
      !bank.ifsc && "IFSC",
    ].filter(Boolean);
    if (errors.length) {
      missing.addRow([
        firm(row),
        row.id,
        row.name,
        money(due),
        errors.join(", "),
      ]);
    } else {
      queue.addRow([
        firm(row),
        row.id,
        row.name,
        bank.bankAccount,
        bank.ifsc,
        bank.bankName || "",
        bank.branch || "",
        money(due),
      ]);
    }
  }
  register.addRow([
    "Total",
    "",
    "",
    money(total),
    money(paid),
    money(outstanding),
  ]).font = { bold: true };
  return workbook;
}

export function payrollAccountingWorkbook(
  month: string,
  report: PayrollReview,
) {
  const rows = approvedPayrollRows(report);
  const workbook = new Excel.Workbook();
  workbook.creator = "Clockdesk";
  const notes = workbook.addWorksheet("Read me");
  notes.addRows([
    ["Accounting report", month, report.scope?.name || "All approved firms"],
    ["Basis", "Approved frozen payroll and recorded salary payments."],
    [
      "Journal",
      "Grouped payroll expense, deduction clearing and salary payable entries; recorded payments use method-specific clearing accounts.",
    ],
    [
      "Account mapping",
      "Map these generic clearing accounts to the firm's ledger before import.",
    ],
    ["Export date", dateKey()],
  ]);
  notes.columns = [{ width: 24 }, { width: 108 }, { width: 30 }];
  const summary = sheet(
    workbook,
    "Firm summary",
    [
      "Firm",
      "Employees",
      "Gross wages (INR)",
      "Deductions (INR)",
      "Net payable (INR)",
      "Paid (INR)",
      "Outstanding (INR)",
    ],
    [30, 15, 22, 22, 22, 20, 22],
    [3, 4, 5, 6, 7],
  );
  const journal = sheet(
    workbook,
    "Payroll journal",
    ["Firm", "Date", "Account", "Description", "Debit (INR)", "Credit (INR)"],
    [30, 17, 34, 48, 20, 20],
    [5, 6],
  );
  const deductions = sheet(
    workbook,
    "Deduction detail",
    [
      "Firm",
      "Employee ID",
      "Employee",
      "Deduction",
      "Amount (INR)",
      "Waived (INR)",
    ],
    [25, 18, 27, 40, 20, 20],
    [5, 6],
  );
  const payments = sheet(
    workbook,
    "Payment reconciliation",
    [
      "Firm",
      "Employee ID",
      "Employee",
      "Net due (INR)",
      "Paid (INR)",
      "Outstanding (INR)",
      "Status",
      "Paid date",
      "Method",
      "Reference",
    ],
    [25, 18, 27, 20, 20, 23, 17, 17, 20, 25],
    [4, 5, 6],
  );
  const groups = new Map<
    string,
    {
      name: string;
      employees: number;
      gross: number;
      deductions: number;
      net: number;
      paid: number;
      lines: Map<string, number>;
      payments: PayrollEmployee[];
    }
  >();
  for (const row of rows) {
    const calculation = row.calculation!;
    const key = row.firmId ?? firm(row);
    const group = groups.get(key) ?? {
      name: firm(row),
      employees: 0,
      gross: 0,
      deductions: 0,
      net: 0,
      paid: 0,
      lines: new Map<string, number>(),
      payments: [],
    };
    group.employees++;
    group.gross += calculation.gross;
    group.deductions += calculation.deductions;
    group.net += calculation.net;
    const paid = row.payment ? calculation.net : 0;
    group.paid += paid;
    if (row.payment) group.payments.push(row);
    groups.set(key, group);
    for (const line of calculation.lines.filter(
      (line) => line.kind === "deduction" && (line.amount || line.waivedAmount),
    )) {
      deductions.addRow([
        firm(row),
        row.id,
        row.name,
        line.name,
        money(line.amount),
        money(line.waivedAmount || 0),
      ]);
      group.lines.set(
        line.name,
        (group.lines.get(line.name) || 0) + line.amount,
      );
    }
    payments.addRow([
      firm(row),
      row.id,
      row.name,
      money(calculation.net),
      money(paid),
      money(calculation.net - paid),
      paymentStatus(row, true),
      row.payment?.paidDate || "",
      row.payment?.method || "",
      row.payment?.reference || "",
    ]);
  }
  const end = days(month + "-01", "Monthly").at(-1)!;
  let totalGross = 0,
    totalDeductions = 0,
    totalNet = 0,
    totalPaid = 0,
    totalEmployees = 0,
    debits = 0,
    credits = 0;
  function entry(
    name: string,
    date: string,
    account: string,
    description: string,
    debit: number,
    credit: number,
  ) {
    if (!debit && !credit) return;
    journal.addRow([
      name,
      date,
      account,
      description,
      money(debit),
      money(credit),
    ]);
    debits += debit;
    credits += credit;
  }
  for (const group of [...groups.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    summary.addRow([
      group.name,
      group.employees,
      money(group.gross),
      money(group.deductions),
      money(group.net),
      money(group.paid),
      money(group.net - group.paid),
    ]);
    totalEmployees += group.employees;
    totalGross += group.gross;
    totalDeductions += group.deductions;
    totalNet += group.net;
    totalPaid += group.paid;
    entry(
      group.name,
      end,
      "Salary expense",
      "Approved gross salary",
      group.gross,
      0,
    );
    for (const [label, amount] of group.lines)
      entry(group.name, end, "Payroll deduction clearing", label, 0, amount);
    entry(
      group.name,
      end,
      "Salary payable",
      "Approved net salary",
      0,
      group.net,
    );
    for (const row of group.payments) {
      const paid = row.payment!;
      const description =
        row.id +
        " · " +
        row.name +
        (paid.reference ? " · " + paid.reference : "");
      const amount = row.calculation!.net;
      entry(
        group.name,
        paid.paidDate,
        "Salary payable",
        description,
        amount,
        0,
      );
      entry(
        group.name,
        paid.paidDate,
        "Payment clearing · " + paid.method,
        description,
        0,
        amount,
      );
    }
  }
  if (debits !== credits) throw Error("Accounting report does not balance");
  journal.addRow(["Total", "", "", "", money(debits), money(credits)]).font = {
    bold: true,
  };
  summary.addRow([
    "Total",
    totalEmployees,
    money(totalGross),
    money(totalDeductions),
    money(totalNet),
    money(totalPaid),
    money(totalNet - totalPaid),
  ]).font = { bold: true };
  return workbook;
}
