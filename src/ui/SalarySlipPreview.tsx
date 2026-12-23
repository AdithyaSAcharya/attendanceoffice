import { Download } from "lucide-react";
import type { SalarySlipDocument, SlipField } from "../shared/salarySlip";
import { Button } from "./components/ui";
import "./salarySlipPreview.css";

function Fields({ values }: { values: SlipField[] }) {
  return (
    <dl className="slip-fields">
      {values.map(([label, value]) => (
        <div className="slip-field" key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SalarySlipPreview({
  slip,
  busy,
  onDownload,
}: {
  slip: SalarySlipDocument;
  busy: boolean;
  onDownload: () => void;
}) {
  return (
    <>
      <div className="slip-toolbar">
        <p>Document preview · saved payroll values</p>
        <Button disabled={busy} onClick={onDownload}>
          <Download size={16} /> Download PDF
        </Button>
      </div>
      <article className="slip-paper" aria-label="Salary slip document">
        <div className="slip-header">
          <div className="text-base font-semibold mb-1">{slip.firm}</div>
          <div>Clockdesk · Payroll</div>
          <h3>{slip.status}</h3>
          <p>{slip.subtitle}</p>
        </div>
        <h4>Employee and payment details</h4>
        <Fields values={slip.metadata} />
        <h4>Attendance summary</h4>
        <Fields values={slip.attendance} />
        <h4>Earnings and deductions</h4>
        <table aria-label="Earnings and deductions">
          <thead>
            <tr>
              <th>Item</th>
              <th>Type</th>
              <th>Calculation</th>
              <th className="slip-number">Amount</th>
            </tr>
          </thead>
          <tbody>
            {slip.lines.map((line, index) => (
              <tr key={index}>
                <td>{line.name}</td>
                <td>{line.type}</td>
                <td>{line.basis}</td>
                <td className="slip-number">{line.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="slip-totals">
          {slip.totals.map(([label, amount], index) => (
            <div
              className={
                "slip-field" +
                (index === slip.totals.length - 1 ? " slip-net" : "")
              }
              key={label}
            >
              <dt>{label}</dt>
              <dd>{amount}</dd>
            </div>
          ))}
        </dl>
        {slip.draftNotice && (
          <div className="slip-draft">{slip.draftNotice}</div>
        )}
        <p className="slip-foot">{slip.footer}</p>
      </article>
    </>
  );
}
