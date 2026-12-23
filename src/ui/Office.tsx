import React, { useState } from "react";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import {
  dateKey,
  days,
  codes,
  register,
  formatOverdueMinutes,
} from "../shared/domain";

function submit(fn: (v: any) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    fn(Object.fromEntries(new FormData(e.currentTarget)));
  };
}
export function Rules({ db, action, busy }: any) {
  return (
    <Card>
      <h2>Attendance rules</h2>
      <p>
        From today, use the first check-in for lateness and completed work minus
        lunch for day credit. Days off are exempt.
      </p>
      <form
        className="rules-grid"
        onSubmit={submit((v) =>
          action("rules", {
            half: +v.half,
            full: +v.full,
            grace: +v.grace,
            minimum: +v.minimum,
            allowance: +v.allowance,
          }),
        )}
      >
        {Object.entries({
          half: "Half day minimum",
          full: "Full day minimum",
          grace: "Late grace",
          minimum: "Minimum per break",
          allowance: "Total break allowance",
        }).map(([k, title]) => (
          <label key={k}>
            {title} · minutes
            <Input
              name={k}
              type="number"
              required
              min={k === "grace" || k === "minimum" ? 0 : 1}
              max={k === "grace" ? 120 : 1439}
              defaultValue={db.policy[k]}
            />
          </label>
        ))}
        <Button disabled={busy}>Save rules</Button>
      </form>
      <p className="mt-3 text-xs">
        Below the half-day minimum, shifts are flagged for review. Only minutes
        beyond the grace period count as late.
      </p>
      <p className="mt-2 text-xs">
        Set minimum to 0 for immediate returns. All breaks share the shift
        allowance. An open break triggers a warning when the allowance runs out
        or the shift ends.
      </p>
    </Card>
  );
}
export function Register({ rows, day }: any) {
  return (
    <Card>
      <h2>Monthly register · {day.slice(0, 7)}</h2>
      <div className="flex gap-x-4 gap-y-1 flex-wrap text-xs mb-4">
        {Object.entries(codes).map(([k, v]) => (
          <span key={k}>
            <b>{k}</b> {v}
          </span>
        ))}
      </div>
      <div className="overflow-auto max-h-96">
        <table className="w-full text-center">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky left-0">Employee</th>
              {days(day, "Monthly").map((d) => (
                <th className="!px-2 text-center" key={d}>
                  {d.slice(-2)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {register(rows, day).map(([id, name, ...values]) => (
              <tr key={id}>
                <td className="sticky left-0 bg-white dark:bg-slate-900 text-left">
                  {name} · {id}
                </td>
                {values.map((v, i) => (
                  <td key={i} title={codes[v]} className="!px-1 !py-2">
                    <span
                      className={
                        "block rounded py-1 text-xs font-semibold min-w-7 " +
                        (v === "P"
                          ? "bg-teal-100 text-teal-900"
                          : v.startsWith("P-")
                            ? "bg-amber-100 text-amber-900"
                            : v === "A"
                              ? "bg-red-100 text-red-900"
                              : v === "L"
                                ? "bg-blue-100 text-blue-900"
                                : v === "HD" || v === "S"
                                  ? "bg-amber-100 text-amber-900"
                                  : v
                                    ? "bg-slate-100 text-slate-700"
                                    : "")
                      }
                    >
                      {v}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function BreakWarnings({ db, open }: any) {
  const [now, tick] = useState(Date.now);
  React.useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  const late = db.openBreaks.filter((b: any) => b.returnDue <= now);
  if (!late.length) return null;
  return (
    <section
      role="alert"
      className="rounded-xl border border-amber-400 p-4 bg-amber-50 text-amber-950 dark:bg-amber-950 dark:text-amber-100"
    >
      <h2>Missing lunch returns · {late.length}</h2>
      {late.map((b: any) => (
        <div key={b.id + b.date} className="flex items-center gap-2 flex-wrap">
          <strong>
            {b.name} · {b.id}
          </strong>
          <span className="mr-auto">
            Out since {b.lunchStart.replace("T", " ")} ·{" "}
            {formatOverdueMinutes((now - b.returnDue) / 60000)} overdue
          </span>
          <Button variant="ghost" onClick={() => open("lunch", b)}>
            Review break
          </Button>
          {db.today.some((x: any) => x.id === b.id && x.date === b.date) && (
            <Button
              onClick={() => open("manual", { ...b, direction: "Lunch in" })}
            >
              Record return
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}

export function BreakEditor({ edit }: any) {
  const [key, setKey] = useState(String(edit.breaks.at(-1)?.seq ?? ""));
  const current = edit.breaks.find((x: any) => String(x.seq) === key);
  return (
    <>
      <label>
        Break on {edit.date}
        <NativeSelect
          name="seq"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        >
          {edit.breaks.map((b: any, i: number) => (
            <option key={b.seq} value={b.seq}>
              {i + 1} · {b.started.replace("T", " ")} –{" "}
              {b.finished?.slice(11) || "Open"}
            </option>
          ))}
          <option value="">Add a missed break</option>
        </NativeSelect>
      </label>
      <div key={key} className="stack">
        <label>
          Lunch out
          <Input
            type="datetime-local"
            name="started"
            step="1"
            defaultValue={current?.started || ""}
            required={!current}
          />
        </label>
        <label>
          Lunch in
          <Input
            type="datetime-local"
            name="finished"
            step="1"
            defaultValue={current?.finished || ""}
          />
        </label>
        {current && <p>Clear both times to remove only this break.</p>}
      </div>
    </>
  );
}
