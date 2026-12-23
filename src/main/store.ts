import Database from "better-sqlite3";
import schema from "./schema.sql";
import type { PayrollFacts, PayrollDayFacts } from "../shared/payroll";
import {
  dateKey,
  days,
  totals,
  offset,
  minutes,
  punch,
  type LeavePreview,
  type LeaveRange,
} from "../shared/domain";
export function open(path: string) {
  const db = new Database(path);
  if (Number(db.pragma("user_version", { simple: true })) > 12)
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
  function ensureFirmAssignments() {
    run("INSERT OR IGNORE INTO firms VALUES('main','Main Office')");
    run(
      "INSERT OR IGNORE INTO firm_assignments SELECT id,joined,'main' FROM employees e WHERE NOT EXISTS (SELECT 1 FROM firm_assignments f WHERE f.id=e.id)",
    );
  }
  function snapshot(initial = false) {
    ensureFirmAssignments();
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
      "SELECT e.*,s.start,s.end,s.off,EXISTS(SELECT 1 FROM fingers f WHERE f.id=e.id) enrolled,coalesce(fa.firmId,'main') firmId,coalesce(fm.name,(SELECT name FROM firms WHERE id='main')) firm FROM employees e JOIN shifts s ON s.name=e.shift LEFT JOIN firm_assignments fa ON fa.id=e.id AND fa.effective=(SELECT max(b.effective) FROM firm_assignments b WHERE b.id=e.id AND b.effective<=?) LEFT JOIN firms fm ON fm.id=fa.firmId ORDER BY e.name",
      dateKey(),
    );
  }
  function firmIdentityAt(
    id: string,
    day: string,
  ): { id: string; name: string } | undefined {
    return all(
      "SELECT f.id,f.name FROM firm_assignments a JOIN firms f ON f.id=a.firmId WHERE a.id=? AND a.effective<=? ORDER BY a.effective DESC LIMIT 1",
      id,
      day,
    )[0];
  }
  function firmAt(id: string, day: string): string | undefined {
    return firmIdentityAt(id, day)?.name;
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
    if (isLeave(id, day))
      throw Error("Cancel approved leave before recording attendance");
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
    for (const pause of pauses(id, day))
      validateLunch(
        { ...plan, day, inDate, outDate: finish, arrival, departure },
        pause,
      );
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
  function policy(day: string) {
    return {
      ...(all(
        "SELECT half,full,grace FROM rules WHERE day<=? ORDER BY day DESC LIMIT 1",
        day,
      )[0] ?? { half: 240, full: 480, grace: 0 }),
      ...(all(
        "SELECT minimum,allowance FROM break_rules WHERE day<=? ORDER BY day DESC LIMIT 1",
        day,
      )[0] ?? { minimum: 0, allowance: 60 }),
    };
  }
  function pauses(id: string, day: string) {
    return all(
      "SELECT * FROM breaks WHERE day=? AND id=? ORDER BY started,seq",
      day,
      id,
    );
  }
  const seconds = (stamp: string) => Date.parse(stamp + "Z") / 1000;
  function validateLunch(a: any, b: any) {
    if (!a) throw Error("Check in before starting a break.");
    if (b.finished && seconds(b.finished) < seconds(b.started))
      throw Error("Lunch in cannot be earlier than Lunch out.");
    if (
      b.started < (a.inDate || a.day) + "T" + a.arrival ||
      (a.departure &&
        (!b.finished ||
          b.finished.slice(0, 16) >
            (a.outDate || a.day) + "T" + a.departure)) ||
      (b.finished || b.started).slice(0, 10) >
        (a.end < a.start ? offset(a.day, 1) : a.day)
    )
      throw Error(
        "Keep every break between check-in and check-out. Edit the break times first.",
      );
  }
  function isLeave(id: string, day: string) {
    return all("SELECT * FROM leaves WHERE day=? AND id=?", day, id)[0];
  }
  function leaveBalance(id: string, year: string) {
    const used = all(
      "SELECT count(*) n FROM leaves WHERE id=? AND substr(day,1,4)=? AND kind<>'Unpaid'",
      id,
      year,
    )[0].n;
    const amount =
      all("SELECT amount FROM allowances WHERE id=? AND year=?", id, year)[0]
        ?.amount ?? 0;
    return { amount, used };
  }

  function requireActiveEmployee(id: string) {
    if (!roster().some((employee) => employee.id === id && employee.active))
      throw Error("Choose an active employee");
  }

  function previewLeave({ id, day, until, kind }: LeaveRange): LeavePreview {
    requireActiveEmployee(id);
    const year = day.slice(0, 4);
    if (until < day || until.slice(0, 4) !== year || !year.startsWith("20"))
      throw Error("Choose a range in one calendar year");
    const dates: string[] = [];
    let skipped = 0;
    for (let date = day; date <= until; date = offset(date, 1)) {
      const employee = assigned(date).find((x) => x.id === id && x.active);
      if (!employee) throw Error("Check employment dates");
      if (rest(employee, date)) {
        skipped++;
        continue;
      }
      if (get(id, date) || isLeave(id, date))
        throw Error("Attendance or leave exists on " + date);
      dates.push(date);
    }
    if (!dates.length) throw Error("No working days in this range");
    const { amount, used } = leaveBalance(id, year);
    const charge = kind === "Unpaid" ? 0 : dates.length;
    return { dates, skipped, charge, remaining: amount - used - charge };
  }

  function manage(
    r: Extract<
      import("../shared/domain").Request,
      { op: "rules" | "allowance" | "leave" | "cancelLeave" | "lunch" }
    >,
    actor: string,
    account: string,
    method = "Manual",
    punchAction?: string,
  ) {
    db.transaction(() => {
      const today = dateKey();
      if (r.op === "rules") {
        const {
          minimum = policy(today).minimum,
          allowance = policy(today).allowance,
        } = r;
        if (minimum > allowance)
          throw Error("Minimum break cannot exceed the shift allowance.");

        if (r.full <= r.half) throw Error("Full day must exceed half day");
        log(
          "",
          today,
          "Effective today",
          "Attendance rules",
          actor,
          account,
          method,
          policy(today),
          r,
        );
        run(
          "INSERT OR REPLACE INTO break_rules VALUES(?,?,?)",
          today,
          minimum,
          allowance,
        );
        run(
          "INSERT OR REPLACE INTO rules VALUES(?,?,?,?)",
          today,
          r.half,
          r.full,
          r.grace,
        );
        return;
      }
      const id = r.id;
      if (r.op === "lunch") {
        const list = pauses(id, r.day),
          old = list.find((x) => x.seq === r.seq);
        if (r.seq && !old) throw Error("Break changed. Refresh and try again.");
        let seq = r.seq;
        if (!r.started) {
          if (!old || r.finished)
            throw Error(
              "Enter Lunch out or clear both times to remove an existing break.",
            );
          run("DELETE FROM breaks WHERE seq=?", seq);
        } else {
          const start = seconds(r.started),
            end = r.finished ? seconds(r.finished) : Infinity;
          validateLunch(get(id, r.day), r);
          if (
            list.some(
              (x) =>
                x.seq !== seq &&
                (!x.finished || seconds(x.finished) > start) &&
                seconds(x.started) < end,
            )
          )
            throw Error("Breaks overlap. Check the other break times.");
          const minimum = policy(r.day).minimum;
          if (end - start < minimum * 60)
            throw Error(
              punchAction
                ? "Minimum break is " +
                    minimum +
                    " min. Try again in " +
                    Math.ceil(minimum * 60 - end + start) +
                    " s."
                : "These times are shorter than the " +
                    minimum +
                    " min minimum.",
            );
          if (seq)
            run(
              "UPDATE breaks SET started=?,finished=? WHERE seq=?",
              r.started,
              r.finished || null,
              seq,
            );
          else
            seq = Number(
              run(
                "INSERT INTO breaks(day,id,started,finished) VALUES(?,?,?,?)",
                r.day,
                id,
                r.started,
                r.finished || null,
              ).lastInsertRowid,
            );
        }
        log(
          id,
          r.day,
          r.reason,
          punchAction ??
            (!r.started
              ? "Break removed"
              : old
                ? "Break corrected"
                : "Break added"),
          actor,
          account,
          method,
          old,
          pauses(id, r.day).find((x) => x.seq === seq),
        );
        return;
      }
      if (r.op === "cancelLeave") {
        const old = isLeave(id, r.day);
        if (!old) throw Error("No leave to cancel");
        run("DELETE FROM leaves WHERE day=? AND id=?", r.day, id);
        log(
          id,
          r.day,
          r.reason,
          "Leave cancelled",
          actor,
          account,
          method,
          old,
        );
        return;
      }
      if (r.op === "allowance") {
        requireActiveEmployee(id);
        const { year } = r;
        const { amount, used } = leaveBalance(id, year);
        if (used > r.amount)
          throw Error("Already booked more days than this allowance");
        run(
          "INSERT OR REPLACE INTO allowances VALUES(?,?,?)",
          id,
          year,
          r.amount,
        );
        log(
          id,
          today,
          "Leave allowance for " + year,
          "Allowance updated",
          actor,
          account,
          method,
          { amount },
          r,
        );
        return;
      }
      const preview = previewLeave(r);
      if (preview.charge && preview.remaining < 0)
        throw Error("Insufficient paid leave. Check the yearly allowance.");
      for (const date of preview.dates) {
        run("INSERT INTO leaves VALUES(?,?,?,?)", date, id, r.kind, r.reason);
        log(
          id,
          date,
          r.reason,
          "Leave approved",
          actor,
          account,
          method,
          null,
          {
            kind: r.kind,
          },
        );
      }
    })();
  }
  function report(
    day: string,
    period: string,
    filter: { employee?: string; department?: string } = {},
  ) {
    const now = new Date();
    const today = dateKey(now);
    return days(day, period)
      .filter((d) => d <= today)
      .flatMap((d) => {
        const rows = new Map(
          all(
            "SELECT a.*,h.name AS holiday FROM attendance a LEFT JOIN holiday_work h USING(day,id) WHERE a.day=?",
            d,
          ).map((a) => [a.id, a]),
        );
        const holiday = all("SELECT name FROM holidays WHERE day=?", d)[0]
          ?.name;
        const rule = policy(d);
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
          const leave = isLeave(e.id, d),
            breaks = pauses(e.id, d),
            pause = breaks.find((x) => !x.finished) ?? breaks.at(-1);
          const close = seconds(
            (overnight ? offset(d, 1) : d) + "T" + plan.end,
          );
          let elapsed = 0,
            after = 0;
          for (const b of breaks)
            if (b.finished) {
              elapsed += seconds(b.finished) - seconds(b.started);
              after += Math.max(
                0,
                seconds(b.finished) - Math.max(close, seconds(b.started)),
              );
            }
          const breakMinutes = Math.round(elapsed / 60);
          const running = pause && !pause.finished;
          const due = running
            ? Math.min(
                new Date(pause.started).getTime() +
                  Math.max(0, rule.allowance * 60 - elapsed) * 1000,
                new Date(
                  (overnight ? offset(d, 1) : d) + "T" + plan.end,
                ).getTime(),
              )
            : 0;
          const stats = totals(a ?? { ...e, rest: off });
          stats.late = Math.max(0, stats.late - rule.grace);
          if (a?.departure) {
            stats.worked = Math.max(0, stats.worked - breakMinutes);
            stats.overtime = off
              ? stats.worked
              : Math.max(
                  0,
                  Math.min(
                    stats.worked,
                    stats.overtime - Math.round(after / 60),
                  ),
                );
          }
          const status = leave
            ? "Leave"
            : pause && !pause.finished
              ? "Lunch"
              : a?.departure && !off && stats.worked < rule.full
                ? stats.worked >= rule.half
                  ? "Half"
                  : "Short"
                : a
                  ? a.departure
                    ? "Complete"
                    : "Open"
                  : off
                    ? "Off"
                    : now <
                        new Date(
                          (overnight ? offset(d, 1) : d) + "T" + plan.end,
                        )
                      ? "Pending"
                      : "Absent";
          const shiftMinutes =
            (minutes(plan.end) - minutes(plan.start) + 1440) % 1440;
          const scheduledMinutes = off
            ? 0
            : Math.max(0, shiftMinutes - rule.allowance);
          const undertime =
            a?.departure && !off
              ? Math.max(0, scheduledMinutes - stats.worked)
              : 0;
          const code = {
            Leave: "L",
            Lunch: "O",
            Open: "O",
            Half: "HD",
            Short: "S",
            Complete:
              "P" + (stats.late ? "-LA" : "") + (stats.early ? "-EL" : ""),
            Absent: "A",
            Pending: "…",
            Off: holiday ? "H" : "WO",
          }[status];
          return [
            {
              date: d,
              id: e.id,
              name: e.name,
              department: e.department,
              status,
              code,
              dayOff: Boolean(off),
              breakMinutes,
              breakSeconds: elapsed,
              excessSeconds: Math.max(0, elapsed - rule.allowance * 60),
              breakCount: breaks.length,
              allowedMinutes: rule.allowance,
              excessMinutes: Math.max(0, breakMinutes - rule.allowance),
              breaks,
              returnDue: due,
              lunchStart: pause?.started || "",
              lunchEnd: pause?.finished || "",
              leaveType: leave?.kind || "",
              overnight,
              shiftStart: plan.start,
              shiftEnd: plan.end,
              inDate: a ? a.inDate || d : "",
              outDate: a?.departure ? a.outDate || d : "",
              arrival: a?.arrival || "",
              departure: a?.departure || "",
              ...stats,
              scheduledMinutes,
              undertime,
              source: a?.source || "",
              holiday: a
                ? (a.holiday ?? (a.rest ? holiday : "")) || ""
                : holiday || "",
            },
          ];
        });
      });
  }
  function emptyPayrollFacts(): PayrollFacts {
    return {
      calendarDays: 0,
      workingDays: 0,
      activeDays: 0,
      payableDays: 0,
      payableCalendarDays: 0,
      workedMinutes: 0,
      overtimeMinutes: 0,
      lateMinutes: 0,
      lateDays: 0,
      absentDays: 0,
      halfDays: 0,
      shortDays: 0,
      earlyMinutes: 0,
      excessBreakMinutes: 0,
      unpaidLeaveDays: 0,
      paidLeaveDays: 0,
      incompleteDays: 0,
      pendingDays: 0,
    };
  }
  function payrollAttendance(month: string) {
    const monthDays = days(month + "-01", "Monthly");
    const now = new Date();
    const today = dateKey(now);
    const people = roster();
    const attendance = new Map<
      string,
      { facts: PayrollFacts; days: PayrollDayFacts[] }
    >(
      people.map((employee) => [
        employee.id,
        {
          facts: { ...emptyPayrollFacts(), calendarDays: monthDays.length },
          days: [],
        },
      ]),
    );
    const firstAssignments = new Map(
      all(
        "SELECT a.* FROM assignments a WHERE effective=(SELECT min(effective) FROM assignments b WHERE b.id=a.id)",
      ).map((a) => [a.id, a]),
    );
    const entries = new Map(
      report(month + "-01", "Monthly").map((row) => [
        row.date + ":" + row.id,
        row,
      ]),
    );
    for (const day of monthDays) {
      const historical = new Map(
        assigned(day).map((employee) => [employee.id, employee]),
      );
      for (const employee of people) {
        const summary = attendance.get(employee.id)!;
        const assignment = historical.get(employee.id);
        const schedule =
          assignment ?? firstAssignments.get(employee.id) ?? employee;
        const row = entries.get(day + ":" + employee.id);
        const off = row ? row.dayOff : Boolean(rest(schedule, day));
        if (!off) summary.facts.workingDays++;
        if (
          day > today ||
          (!assignment?.active && !row) ||
          day < employee.joined
        )
          continue;
        const fact = emptyPayrollFacts();
        if (assignment?.active || row?.arrival) fact.activeDays++;
        if (!row) {
          if (off && assignment?.active) fact.payableCalendarDays++;
        } else {
          const paidLeave =
            row.status === "Leave" && row.leaveType !== "Unpaid";
          if (row.status === "Absent") fact.absentDays++;
          if (row.status === "Half") fact.halfDays++;
          if (row.status === "Short") fact.shortDays++;
          if (row.status === "Leave") {
            if (paidLeave) fact.paidLeaveDays++;
            else fact.unpaidLeaveDays++;
          }
          if (
            row.status === "Open" ||
            row.status === "Lunch" ||
            row.status === "Pending"
          ) {
            const endDate = row.overnight ? offset(day, 1) : day;
            const shiftEnd = new Date(endDate + "T" + row.shiftEnd).getTime();
            if (
              now.getTime() >= shiftEnd ||
              (row.returnDue && now.getTime() >= row.returnDue)
            )
              fact.incompleteDays++;
            else fact.pendingDays++;
          }
          if (row.late > 0) fact.lateDays++;
          fact.lateMinutes += row.late;
          if (row.departure) {
            fact.workedMinutes += row.worked;
            fact.overtimeMinutes += row.overtime;
            fact.earlyMinutes += row.early;
            fact.excessBreakMinutes += row.excessMinutes;
          }
          const credit =
            paidLeave || row.status === "Complete"
              ? 1
              : row.status === "Half"
                ? 0.5
                : 0;
          if (!off) fact.payableDays += credit;
          fact.payableCalendarDays += off ? 1 : credit;
        }
        const status = row?.holiday
          ? row.arrival
            ? "Holiday work"
            : "Holiday"
          : row?.status === "Leave"
            ? row.leaveType + " leave"
            : row?.status === "Complete" && row.code !== "P"
              ? row.code
              : (row?.status ?? (off ? "Off" : "No record"));
        summary.days.push({ date: day, status, facts: fact });
        for (const key of Object.keys(fact) as (keyof PayrollFacts)[])
          summary.facts[key] += fact[key];
      }
    }
    return attendance;
  }
  function payrollFacts(month: string) {
    return new Map(
      [...payrollAttendance(month)].map(([id, value]) => [id, value.facts]),
    );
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
    const pause = pauses(id, day).find((b) => !b.finished);
    if (direction === "Lunch out" || direction === "Lunch in") {
      if (!old || old.departure)
        throw Error("No active shift. Check in before starting a break.");
      const out = direction === "Lunch out";
      if (out && pause)
        throw Error("Already on a break. Choose Lunch in to return.");
      if (!out && !pause)
        throw Error("No open break. Choose Lunch out to start one.");
      const stamp = date + "T" + now.toTimeString().slice(0, 8);
      manage(
        {
          op: "lunch",
          id,
          day,
          seq: pause?.seq,
          started: out ? stamp : pause.started,
          finished: out ? "" : stamp,
          reason,
        },
        actor,
        account,
        method,
        direction,
      );
      return stamp.slice(11);
    }
    if (pause)
      throw Error("Still on a break. Choose Lunch in before continuing.");
    if (direction === "Out" && old?.departure)
      throw Error(
        "Already checked out at " +
          old.departure +
          ". Ask an administrator to correct this shift.",
      );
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
    const openBreaks = all(
      "SELECT b.*,a.start,a.end,e.name FROM breaks b JOIN attendance a USING(day,id) JOIN employees e USING(id) WHERE b.finished IS NULL",
    )
      .map((b) => {
        const r = report(b.day, "Daily", { employee: b.id })[0];
        return r;
      })
      .filter(Boolean);
    return { today, missing, openBreaks };
  }
  return {
    manage,
    previewLeave,
    policy,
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
    firmAt,
    firmIdentityAt,
    report,
    payrollFacts,
    payrollAttendance,
  };
}
