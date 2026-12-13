import React, { useState } from "react";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import { dateKey, days, codes, register } from "../shared/domain";
import { CalendarDays } from "lucide-react";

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
        className="flex gap-4 flex-wrap items-end mt-4"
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
export function Leave({ db, action, busy, open }: any) {
  const people = db.people.filter((p: any) => p.active),
    today = dateKey();
  const [id, set] = useState(people[0]?.id || ""),
    [year, Y] = useState(today.slice(0, 4)),
    [start, D] = useState(today);
  const booked = db.leaves.filter((l: any) => l.day.startsWith(year));
  const balance = (key: string) => {
    const allowance =
      db.allowances.find((a: any) => a.year === year && a.id === key)?.amount ||
      0;
    const used = booked.filter(
      (l: any) => l.id === key && l.kind !== "Unpaid",
    ).length;
    return { allowance, used, left: allowance - used };
  };
  const b = balance(id);
  return (
    <>
      <Card>
        <div className="flex items-end flex-wrap gap-4">
          <label>
            Employee
            <NativeSelect value={id} onChange={(e) => set(e.target.value)}>
              {people.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.id}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label>
            Year
            <NativeSelect
              value={year}
              onChange={(e) => {
                Y(e.target.value);
                D(e.target.value + "-01-01");
              }}
            >
              {Array.from(
                new Set([
                  +today.slice(0, 4) - 1,
                  +today.slice(0, 4),
                  +today.slice(0, 4) + 1,
                  ...db.leaves.map((l: any) => +l.day.slice(0, 4)),
                ]),
              ).map((y) => (
                <option key={y}>{y}</option>
              ))}
            </NativeSelect>
          </label>
          <form
            className="flex items-end gap-3"
            key={id + year + b.allowance}
            onSubmit={submit((v) =>
              action("allowance", { id, year, amount: +v.amount }),
            )}
          >
            <label>
              Paid days per year
              <Input
                name="amount"
                type="number"
                min="0"
                max="366"
                defaultValue={b.allowance}
                required
              />
            </label>
            <Button disabled={busy || !id} variant="outline">
              Save allowance
            </Button>
          </form>
        </div>
        <div className="mt-5 rounded-lg bg-teal-50 dark:bg-teal-950 px-4 py-3 flex items-center gap-3">
          <CalendarDays size={20} />
          <strong>{b.left} paid days left</strong>
          <span>
            {" "}
            · {b.used} booked of {b.allowance}
          </span>
        </div>
      </Card>
      <Card>
        <h2>Approve leave</h2>
        <p>
          Annual, sick and casual leave share the paid balance. Holidays and
          weekly days off are skipped.
        </p>
        <form
          key={id + year}
          className="mt-4 flex flex-wrap gap-3 items-end"
          onSubmit={submit((v) => action("leave", { id, ...v }))}
        >
          <label>
            Type
            <NativeSelect name="kind">
              {["Annual", "Sick", "Casual", "Unpaid"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </NativeSelect>
          </label>
          <label>
            From
            <Input
              type="date"
              name="day"
              min={year + "-01-01"}
              max={year + "-12-31"}
              value={start}
              onChange={(e) => D(e.target.value)}
              required
            />
          </label>
          <label>
            Through
            <Input
              type="date"
              name="until"
              key={start}
              min={start}
              max={year + "-12-31"}
              defaultValue={start}
              required
            />
          </label>
          <label className="grow">
            Reason
            <Input
              name="reason"
              placeholder="Brief reason"
              required
              maxLength={80}
            />
          </label>
          <Button disabled={busy || !id}>Approve leave</Button>
        </form>
      </Card>
      <Card>
        <h2>Approved dates · {year}</h2>
        {!booked.length ? (
          <p>No leave booked this year.</p>
        ) : (
          <div className="overflow-auto max-h-72">
            <table className="w-full">
              <thead>
                <tr>
                  {["Employee", "Date", "Type", "Reason", ""].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {booked.map((l: any) => (
                  <tr key={l.id + l.day}>
                    <td>
                      {db.people.find((p: any) => p.id === l.id)?.name} · {l.id}
                    </td>
                    <td>{l.day}</td>
                    <td>{l.kind}</td>
                    <td>{l.reason}</td>
                    <td>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          open("cancelLeave", { id: l.id, day: l.day })
                        }
                      >
                        Cancel leave
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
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
            {Math.floor((now - b.returnDue) / 60000)} min overdue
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
