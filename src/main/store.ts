import Database from "better-sqlite3";
import schema from "./schema.sql";
import {
  dateKey,
  days,
  totals,
  offset,
  minutes,
  punch,
} from "../shared/domain";
export function open(path: string) {
  const db = new Database(path);
  if (Number(db.pragma("user_version", { simple: true })) > 4)
    throw Error("Newer database");
  db.pragma("secure_delete=ON");
  // Older CHECK constraints reject both overnight shift definitions and next-day punches.
  if (
    Number(db.pragma("user_version", { simple: true })) < 4 &&
    db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='attendance'",
      )
      .get()
  ) {
    db.pragma("foreign_keys=OFF");
    try {
      db.transaction(() => {
        for (const t of ["shifts", "attendance"]) {
          const create = schema
            .split("\n")
            .find((l) =>
              l.startsWith("CREATE TABLE IF NOT EXISTS " + t + "("),
            )!;
          const columns =
            t === "shifts"
              ? "name,start,end,off"
              : "id,day,arrival,departure,start,end,rest,source";
          db.exec(create.replace(" " + t + "(", " new_" + t + "("));
          db.exec(
            `INSERT INTO new_${t}(${columns}) SELECT ${columns} FROM ${t}; DROP TABLE ${t}; ALTER TABLE new_${t} RENAME TO ${t};`,
          );
        }
        if (db.prepare("PRAGMA foreign_key_check").all().length)
          throw Error("Migration failed integrity checks");
        db.pragma("user_version=4");
      })();
    } finally {
      db.pragma("foreign_keys=ON");
    }
  }
  db.exec(schema);
  db.pragma("temp_store=MEMORY");
  function snapshot(initial = false) {
    run(
      `INSERT OR REPLACE INTO assignments SELECT e.id, ${initial ? "e.joined" : "?"},e.active,e.name,e.department,s.start,s.end,s.off FROM employees e JOIN shifts s ON e.shift=s.name ${initial ? "WHERE NOT EXISTS(SELECT 1 FROM assignments a WHERE a.id=e.id)" : ""}`,
      ...(initial ? [] : [dateKey()]),
    );
  }
  snapshot(true);
  function assigned(day: string) {
    return all(
      "SELECT a.* FROM assignments a WHERE effective=(SELECT max(effective) FROM assignments b WHERE b.id=a.id AND b.effective<=?) ORDER BY name",
      day,
    );
  }

  function all(sql: string, ...params: unknown[]): any[] {
    return db.prepare(sql).all(...params);
  }
  function run(sql: string, ...params: unknown[]) {
    return db.prepare(sql).run(...params);
  }
  function roster() {
    return all(
      "SELECT e.*,s.start,s.end,s.off,EXISTS(SELECT 1 FROM fingers f WHERE f.id=e.id) enrolled FROM employees e JOIN shifts s ON s.name=e.shift ORDER BY e.name",
    );
  }
  function rest(e: any, day: string) {
    return Number(
      e.off.split(",").includes(String(new Date(day + "T12:00:00").getDay())) ||
        !!all("SELECT 1 FROM holidays WHERE day=?", day).length,
    );
  }
  function get(id: string, day: string) {
    return all("SELECT * FROM attendance WHERE id=? AND day=?", id, day)[0];
  }
  function log(
    id: string,
    day: string,
    reason: string,
    action: string,
    actor: string,
    account: string,
    method: string,
    previous: any = null,
    current: any = null,
  ) {
    const subject =
      all("SELECT name FROM employees WHERE id=?", id)[0]?.name ?? "Unknown";
    const seq = run(
      "INSERT INTO audit(at,id,day,reason,previous,current) VALUES(?,?,?,?,?,?)",
      new Date().toISOString(),
      id,
      day,
      reason,
      JSON.stringify(previous ?? null),
      JSON.stringify(current ?? null),
    ).lastInsertRowid;
    run(
      "INSERT INTO event_info VALUES(?,?,?,?,?,?)",
      seq,
      action,
      actor,
      account,
      subject,
      method,
    );
  }
  function record(
    id: string,
    day: string,
    arrival: string,
    departure: string | null,
    source: string,
    reason?: string,
    action = "Correction",
    actor = "Administrator",
    account = "",
    inDate = day,
    outDate?: string,
  ) {
    const e = assigned(day).find((x) => x.id === id);
    const existing = get(id, day);
    if (!e || (!e.active && !existing) || day > dateKey())
      throw Error("Check employment dates");
    const plan = existing ?? e,
      night = plan.end < plan.start;
    const next = offset(day, 1);
    const finish = departure
      ? outDate || (night && departure < arrival ? next : inDate)
      : null;
    if (
      ![day, ...(night ? [next] : [])].includes(inDate) ||
      inDate > dateKey() ||
      (finish &&
        (![day, ...(night ? [next] : [])].includes(finish) ||
          finish > dateKey()))
    )
      throw Error("Check the punch dates for this shift");
    const length = departure
      ? minutes(departure) -
        minutes(arrival) +
        (finish === inDate ? 0 : finish === next ? 1440 : -1440)
      : 0;
    if (departure && (length <= 0 || length >= 1440))
      throw Error("Check-out must follow check-in by less than 24 hours");
    if (
      all(
        "SELECT 1 FROM attendance WHERE id=? AND day<>? AND coalesce(inDate,day)||arrival < ? AND (coalesce(outDate,day)||departure > ? OR (departure IS NULL AND coalesce(inDate,day)||arrival >= ?))",
        id,
        day,
        finish ? finish + departure : inDate + arrival + "0",
        inDate + arrival,
        inDate + arrival,
      ).length
    )
      throw Error("These times overlap another shift");
    db.transaction(() => {
      const old = get(id, day);
      run(
        "INSERT INTO attendance VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(day,id) DO UPDATE SET arrival=excluded.arrival,departure=excluded.departure,source=excluded.source,inDate=excluded.inDate,outDate=excluded.outDate",
        id,
        day,
        arrival,
        departure,
        e.start,
        e.end,
        rest(e, day),
        old?.source === "Manual" ? "Manual" : source,
        inDate,
        finish,
      );
      if (!old)
        run(
          "INSERT INTO holiday_work SELECT day,?,name FROM holidays WHERE day=?",
          id,
          day,
        );
      if (reason)
        log(id, day, reason, action, actor, account, source, old, get(id, day));
    })();
  }
  function report(
    day: string,
    period: string,
    filter: { employee?: string; department?: string } = {},
  ) {
    return days(day, period)
      .filter((d) => d <= dateKey())
      .flatMap((d) => {
        const rows = new Map(
          all(
            "SELECT a.*,h.name AS holiday FROM attendance a LEFT JOIN holiday_work h USING(day,id) WHERE a.day=?",
            d,
          ).map((a) => [a.id, a]),
        );
        const holiday = all("SELECT name FROM holidays WHERE day=?", d)[0]
          ?.name;
        return assigned(d).flatMap((e) => {
          if (
            (filter.employee && filter.employee !== e.id) ||
            (filter.department && filter.department !== e.department)
          )
            return [];
          const a = rows.get(e.id);
          if (!a && (!e.active || d < e.joined)) return [];
          const plan = a ?? e;
          const overnight = plan.end < plan.start;
          const off = a?.rest ?? rest(e, d);
          return [
            {
              date: d,
              id: e.id,
              name: e.name,
              department: e.department,
              status: a
                ? a.departure
                  ? "Complete"
                  : "Open"
                : off
                  ? "Off"
                  : d === dateKey() ||
                      (overnight &&
                        offset(d, 1) === dateKey() &&
                        new Date().toTimeString().slice(0, 5) < plan.end)
                    ? "Pending"
                    : "Absent",
              overnight,
              shiftStart: plan.start,
              shiftEnd: plan.end,
              inDate: a ? a.inDate || d : "",
              outDate: a?.departure ? a.outDate || d : "",
              arrival: a?.arrival || "",
              departure: a?.departure || "",
              ...totals(a ?? { ...e, rest: off }),
              source: a?.source || "",
              holiday: a
                ? (a.holiday ?? (a.rest ? holiday : "")) || ""
                : holiday || "",
            },
          ];
        });
      });
  }
  function workDay(id: string, day: string, time: string) {
    const prior = offset(day, -1),
      prev = get(id, prior);
    if (get(id, day)) return day;
    const plan = prev ?? assigned(prior).find((x) => x.id === id && x.active);
    if (plan && plan.end < plan.start) {
      if (prev && !prev.departure && time < plan.start) return prior;
      if (!prev && time < plan.end) return prior;
    }
    return day;
  }
  function clock(
    id: string,
    direction: string,
    now: Date,
    method: string,
    reason: string,
    actor: string,
    account: string,
    expectedDay?: string,
  ) {
    const date = dateKey(now),
      time = now.toTimeString().slice(0, 5);
    const day = workDay(id, date, time),
      old = get(id, day);
    if (expectedDay && expectedDay !== day)
      throw Error("The shift changed. Refresh Today and try again.");
    const previous = get(id, offset(day, -1));
    if (
      direction === "In" &&
      previous?.departure === null &&
      previous.start > previous.end
    )
      throw Error("Correct the previous overnight check-out first");
    const [a, b] = punch(
      direction,
      old,
      time,
      !!old && date > (old.inDate || day),
    );
    record(
      id,
      day,
      a!,
      b,
      method,
      reason,
      "Check-" + direction.toLowerCase(),
      actor,
      account,
      old?.inDate || date,
      date,
    );
    return time;
  }
  function dashboard(now = new Date()) {
    const day = dateKey(now),
      time = now.toTimeString().slice(0, 5),
      prior = offset(day, -1);
    const yesterday = new Map(report(prior, "Daily").map((x) => [x.id, x]));
    const today = report(day, "Daily").map((x) => {
      const priorRow = yesterday.get(x.id);
      if (!priorRow || workDay(x.id, day, time) !== prior) return x;
      return priorRow.status === "Absent"
        ? { ...priorRow, status: "Pending" }
        : priorRow;
    });
    const missing = all(
      "SELECT a.*,e.name,e.department FROM attendance a JOIN employees e ON e.id=a.id WHERE a.departure IS NULL AND a.day<? ORDER BY a.day DESC",
      day,
    )
      .filter((x) => x.end > x.start || x.day < prior || time >= x.end)
      .map((x) => ({
        ...x,
        date: x.day,
        inDate: x.inDate || x.day,
        overnight: x.end < x.start,
        shiftEnd: x.end,
      }));
    return { today, missing };
  }
  return {
    clock,
    dashboard,
    log,
    snapshot,
    db,
    all,
    run,
    record,
    get,
    roster,
    report,
  };
}
