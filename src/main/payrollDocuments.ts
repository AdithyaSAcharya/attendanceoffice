import Excel from "exceljs";
import {
  hasPayrollActivity,
  paymentStatus,
  type PayrollEmployee,
  type PayrollReview,
} from "../shared/payroll";

const money = (paise: number) => paise / 100;
const rupees = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(
    money(paise),
  );

export function payrollWorkbook(month: string, report: PayrollReview) {
  const workbook = new Excel.Workbook();
  workbook.creator = "Clockdesk";
  const summary = workbook.addWorksheet("Payroll summary", {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  const details = workbook.addWorksheet("Salary breakdown", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const rows = report.approval
    ? report.employees
    : report.employees.filter(hasPayrollActivity);
  summary.addRow(["Payroll month", month]);
  summary.addRow([
    "Status",
    report.approval ? "Approved and locked" : "Draft calculation",
  ]);
  summary.addRow([
    "Approved by",
    report.approval?.approvedBy || "",
    "Approved at",
    report.approval?.approvedAt || "",
  ]);
  const headers = [
    "Employee ID",
    "Employee",
    "Department",
    "Salary grade",
    "Payable days",
    "Paid leave",
    "Unpaid leave",
    "Overtime hours",
    "Gross (INR)",
    "Deductions (INR)",
    "Net (INR)",
    "Payment status",
    "Payment date",
    "Method",
    "Reference",
    "Recorded by",
  ];
  summary.addRow(headers);
  summary.columns = headers.map((_, i) => ({
    width: [16, 27, 20, 23, 15, 14, 15, 15, 18, 18, 18, 20, 16, 18, 22, 20][i],
  }));
  const detailHeaders = [
    "Employee ID",
    "Employee",
    "Line item",
    "Type",
    "Calculation",
    "Quantity",
    "Rate",
    "Amount (INR)",
  ];
  details.addRow(detailHeaders);
  details.columns = detailHeaders.map((_, i) => ({
    width: [16, 26, 29, 15, 45, 16, 16, 18][i],
  }));
  let gross = 0,
    deductions = 0,
    net = 0;
  for (const row of rows) {
    const c = row.calculation;
    const status = c ? paymentStatus(row, !!report.approval) : "Unassigned";
    summary.addRow([
      row.id,
      row.name,
      row.department,
      row.assignment?.grade || "",
      row.facts.payableDays,
      row.facts.paidLeaveDays,
      row.facts.unpaidLeaveDays,
      row.facts.overtimeMinutes / 60,
      c ? money(c.gross) : null,
      c ? money(c.deductions) : null,
      c ? money(c.net) : null,
      status,
      row.payment?.paidDate || "",
      row.payment?.method || "",
      row.payment?.reference || "",
      row.payment?.recordedBy || "",
    ]);
    if (!c) continue;
    gross += c.gross;
    deductions += c.deductions;
    net += c.net;
    for (const line of c.lines)
      details.addRow([
        row.id,
        row.name,
        line.name,
        line.kind === "earning" ? "Earning" : "Deduction",
        line.basis,
        line.quantity,
        line.basis === "% of calculated base salary"
          ? line.rate / 100 + "%"
          : money(line.rate),
        money(line.amount),
      ]);
  }
  const total = summary.addRow([
    "Total",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    money(gross),
    money(deductions),
    money(net),
  ]);
  total.font = { bold: true };
  for (const col of [9, 10, 11]) summary.getColumn(col).numFmt = "#,##0.00";
  summary.getColumn(8).numFmt = "0.00";
  details.getColumn(8).numFmt = "#,##0.00";
  for (const [sheet, row] of [
    [summary, 4],
    [details, 1],
  ] as const) {
    const header = sheet.getRow(row);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF14534E" },
      };
    });
    sheet.autoFilter = {
      from: { row, column: 1 },
      to: { row, column: sheet.columnCount },
    };
  }
  return workbook;
}

function escape(value: string | number) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function salarySlipHtml(
  month: string,
  report: PayrollReview,
  employee: PayrollEmployee,
) {
  const c = employee.calculation;
  if (!c) throw Error("Assign a salary grade before generating a salary slip");
  const status = report.approval
    ? "Approved salary slip"
    : "Draft salary calculation";
  const facts = employee.facts;
  const metadata = [
    ["Employee", employee.name],
    ["Employee ID", employee.id],
    ["Department", employee.department || "—"],
    ["Salary grade", employee.assignment?.grade || "—"],
    ["Payroll month", month],
    ["Payment status", paymentStatus(employee, !!report.approval)],
    ["Approved by", report.approval?.approvedBy || "Pending approval"],
    [
      "Approved at",
      report.approval?.approvedAt
        ? new Date(report.approval.approvedAt).toLocaleString("en-IN")
        : "—",
    ],
    ...(employee.payment
      ? [
          ["Payment date", employee.payment.paidDate],
          ["Payment method", employee.payment.method],
          ["Payment reference", employee.payment.reference || "—"],
        ]
      : []),
  ];
  const stats = [
    ["Scheduled working days", facts.workingDays],
    ["Payable working days", facts.payableDays],
    ["Paid leave days", facts.paidLeaveDays],
    ["Unpaid leave days", facts.unpaidLeaveDays],
    ["Overtime hours", (facts.overtimeMinutes / 60).toFixed(2)],
  ];
  const fields = (values: (string | number)[][]) =>
    values
      .map(
        ([label, value]) =>
          `<div class="field"><span>${escape(label)}</span><strong>${escape(value)}</strong></div>`,
      )
      .join("");
  const lines = c.lines
    .map(
      (line) =>
        `<tr><td>${escape(line.name)}</td><td>${escape(line.kind === "earning" ? "Earning" : "Deduction")}</td><td>${escape(line.basis)}</td><td class="number">${escape(line.kind === "deduction" ? "−" : "")}${escape(rupees(line.amount))}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Clockdesk salary slip</title><style>
  @page{size:A4;margin:15mm}*{box-sizing:border-box}html,body{background:#fff}body{font:13px Arial,sans-serif;color:#152b2d;margin:0}h1{font-size:25px;margin:0 0 6px}h2{font-size:15px;margin:20px 0 9px}.header{padding:15px;background:#103435;color:white;border-radius:8px}.header p{margin:4px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 20px;padding:12px 0}.field{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid #dbe4e4;padding:6px 0}.field span{color:#4d6263;font-size:11px}.field strong{text-align:right;overflow-wrap:anywhere;font-weight:600}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{text-align:left;border-bottom:1px solid #dbe4e4;padding:9px 7px;overflow-wrap:anywhere}th{background:#eaf3f2;font-size:11px}tr{break-inside:avoid}thead{display:table-header-group}.number{text-align:right}.totals{margin-top:17px;padding:12px;border:1px solid #c8dfdb;border-radius:5px;break-inside:avoid}.net{font-size:18px;color:#0b6b60}.draft{margin-top:15px;padding:9px;background:#fff0d6;font-size:12px}.foot{margin-top:20px;color:#53696b;font-size:10px}</style></head><body>
  <div class="header"><div>Clockdesk · Payroll</div><h1>${escape(status)}</h1><p>${escape(month)} · ${escape(employee.name)}</p></div>
  <h2>Employee and payment details</h2><div class="grid">${fields(metadata)}</div>
  <h2>Attendance summary</h2><div class="grid">${fields(stats)}</div>
  <h2>Earnings and deductions</h2><table><thead><tr><th>Item</th><th>Type</th><th>Calculation</th><th class="number">Amount</th></tr></thead><tbody>${lines}</tbody></table>
  <div class="totals"><div class="field"><span>Gross earnings</span><strong>${escape(rupees(c.gross))}</strong></div><div class="field"><span>Total deductions</span><strong>${escape(rupees(c.deductions))}</strong></div><div class="field net"><span>Net salary</span><strong>${escape(rupees(c.net))}</strong></div></div>
  ${report.approval ? "" : '<div class="draft">Draft calculation. Payroll has not been approved and amounts may change.</div>'}
  <p class="foot">Generated from Clockdesk local payroll records.</p></body></html>`;
}
