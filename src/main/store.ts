import Database from "better-sqlite3";
import schema from "./schema.sql";
import { dateKey, days, totals } from "../shared/domain";
export function open(path: string) {
  const db = new Database(path);
  if (Number(db.pragma("user_version", { simple: true })) > 3)
    throw Error("Newer database");
  db.pragma("secure_delete=ON");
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
  ) {
    const e = assigned(day).find((x) => x.id === id);
    if (
      !e ||
      (!e.active && !get(id, day)) ||
      day > dateKey() ||
      (departure && departure <= arrival)
    )
      throw Error("Check employment dates and punch order");
    db.transaction(() => {
      const old = get(id, day);
      run(
        "INSERT INTO attendance VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(day,id) DO UPDATE SET arrival=excluded.arrival,departure=excluded.departure,source=excluded.source",
        id,
        day,
        arrival,
        departure,
        e.start,
        e.end,
        rest(e, day),
        old?.source === "Manual" ? "Manual" : source,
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
                  : d === dateKey()
                    ? "Pending"
                    : "Absent",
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
  return { log, snapshot, db, all, run, record, get, roster, report };
}
