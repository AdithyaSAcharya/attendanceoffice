import Excel from "exceljs";
import {
  hasPayrollActivity,
  approvalForEmployee,
  paymentStatus,
  type PayrollEmployee,
  type PayrollReview,
} from "../shared/payroll";
import { makeSalarySlip } from "../shared/salarySlip";

const money = (paise: number) => paise / 100;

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
    report.approval
      ? "Approved and locked"
      : rows.some((row) => row.approval)
        ? "Firm-wise payroll"
        : "Draft calculation",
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
    "Firm",
    "Approved by (firm)",
    "Approved at (firm)",
  ];
  summary.addRow(headers);
  summary.columns = headers.map((_, i) => ({
    width: [
      16, 27, 20, 23, 15, 14, 15, 15, 18, 18, 18, 20, 16, 18, 22, 20, 24, 24,
      24,
    ][i],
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
    "Waived amount (INR)",
  ];
  details.addRow(detailHeaders);
  details.columns = detailHeaders.map((_, i) => ({
    width: [16, 26, 29, 19, 45, 16, 16, 18, 20][i],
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
      row.firm || "—",
      approvalForEmployee(report, row)?.approvedBy || "",
      approvalForEmployee(report, row)?.approvedAt || "",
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
        line.waivedAmount
          ? "Waived deduction"
          : line.kind === "earning"
            ? "Earning"
            : "Deduction",
        line.basis,
        line.quantity,
        line.basis === "% of calculated base salary"
          ? line.rate / 100 + "%"
          : money(line.rate),
        money(line.amount),
        line.waivedAmount ? money(line.waivedAmount) : null,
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
  details.getColumn(9).numFmt = "#,##0.00";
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
  const slip = makeSalarySlip(month, report, employee);
  const fields = (values: (string | number)[][]) =>
    values
      .map(
        ([label, value]) =>
          `<div class="field"><span>${escape(label)}</span><strong>${escape(value)}</strong></div>`,
      )
      .join("");
  const lines = slip.lines
    .map(
      (line) =>
        `<tr><td>${escape(line.name)}</td><td>${escape(line.type)}</td><td>${escape(line.basis)}</td><td class="number">${escape(line.amount)}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Clockdesk salary slip</title><style>
  @page{size:A4;margin:15mm}*{box-sizing:border-box}html,body{background:#fff}body{font:13px Arial,sans-serif;color:#152b2d;margin:0}h1{font-size:25px;margin:0 0 6px}h2{font-size:15px;margin:20px 0 9px}.header{padding:15px;background:#103435;color:white;border-radius:8px}.header p{margin:4px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 20px;padding:12px 0}.field{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid #dbe4e4;padding:6px 0}.field span{color:#4d6263;font-size:11px}.field strong{text-align:right;overflow-wrap:anywhere;font-weight:600}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{text-align:left;border-bottom:1px solid #dbe4e4;padding:9px 7px;overflow-wrap:anywhere}th{background:#eaf3f2;font-size:11px}tr{break-inside:avoid}thead{display:table-header-group}.number{text-align:right}.totals{margin-top:17px;padding:12px;border:1px solid #c8dfdb;border-radius:5px;break-inside:avoid}.net{font-size:18px;color:#0b6b60}.draft{margin-top:15px;padding:9px;background:#fff0d6;font-size:12px}.foot{margin-top:20px;color:#53696b;font-size:10px}</style></head><body>
  <div class="header"><div style="font-size:16px;font-weight:bold">${escape(slip.firm)}</div><div>Clockdesk · Payroll</div><h1>${escape(slip.status)}</h1><p>${escape(slip.subtitle)}</p></div>
  <h2>Employee and payment details</h2><div class="grid">${fields(slip.metadata)}</div>
  <h2>Attendance summary</h2><div class="grid">${fields(slip.attendance)}</div>
  <h2>Earnings and deductions</h2><table><thead><tr><th>Item</th><th>Type</th><th>Calculation</th><th class="number">Amount</th></tr></thead><tbody>${lines}</tbody></table>
  <div class="totals">${slip.totals.map(([label, value], index) => `<div class="field${index === slip.totals.length - 1 ? " net" : ""}"><span>${escape(label)}</span><strong>${escape(value)}</strong></div>`).join("")}</div>
  ${slip.draftNotice ? `<div class="draft">${escape(slip.draftNotice)}</div>` : ""}
  <p class="foot">${escape(slip.footer)}</p></body></html>`;
}
