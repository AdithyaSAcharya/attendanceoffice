import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clock-"));
function bundle(entry, extra = {}) {
  const code = buildSync({
    entryPoints: [entry],
    platform: "node",
    bundle: true,
    external: ["electron", "better-sqlite3", "exceljs"],
    loader: { ".sql": "text" },
    write: false,
  }).outputFiles[0].text;
  const m = { exports: {} };
  new Function("require", "module", "__dirname", code)(
    (k) => extra[k] ?? require(k),
    m,
    dir,
  );
  return m.exports;
}
const { days, totals, dateKey, punch, request, formatOverdueMinutes } = bundle(
  "src/shared/domain.ts",
);
test("Overdue times display readable days and hours", () => {
  assert.equal(formatOverdueMinutes(51748), "35d 22h 28m");
  assert.equal(formatOverdueMinutes(61), "1h 1m");
  assert.equal(formatOverdueMinutes(17), "17 min");
});
test("leap month, Monday weeks and year boundary", () => {
  assert.equal(days("2024-02-01", "Monthly").length, 29);
  assert.equal(days("2025-01-01", "Weekly")[0], "2024-12-30");
});
test("late, early, holiday and after-hours", () => {
  const row = {
    arrival: "09:11",
    departure: "17:45",
    start: "09:00",
    end: "18:00",
    rest: 0,
  };
  assert.deepEqual(totals(row), {
    worked: 514,
    late: 11,
    early: 15,
    overtime: 0,
  });
  assert.equal(totals({ ...row, rest: 1 }).overtime, 514);
  assert.equal(totals({ ...row, departure: "19:00" }).overtime, 60);
});
test("invalid IPC and duplicate punches", () => {
  assert.throws(() => request.parse({ op: "correct" }));
  assert.throws(() => punch("In", { arrival: "09:00" }, "10:00"));
  assert.throws(() => punch("Out", undefined, "12:00"));
});
test("Windows provider fails closed", async () => {
  const { Windows } = bundle("src/main/scanner.ts");
  const reader = new Windows(path.join(dir, "missing.exe"));
  assert.equal(await reader.status(), "Reader unavailable");
  await assert.rejects(reader.identify(new Map()));
});
test("IPC, persistence, synthetic enrollment, export and recovery", async () => {
  let win, close;
  const photoPath = path.join(dir, "synthetic-photo.png");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/X2sAAAAASUVORK5CYII=",
    "base64",
  );
  fs.writeFileSync(photoPath, png);
  let chosenPhoto = photoPath;
  const photo = {
    isEmpty: () => false,
    getSize: () => ({ width: 1, height: 1 }),
    toJPEG: () => Buffer.from([255, 216, 255, 217]),
  };
  const handlers = new Map();
  const electron = {
    app: {
      requestSingleInstanceLock: () => true,
      whenReady: () => Promise.resolve(),
      getPath: () => dir,
      quit() {},
    },
    BrowserWindow: class {
      constructor() {
        win = this;
      }
      webContents = { on() {}, setWindowOpenHandler() {}, mainFrame: {} };
      on(_, fn) {
        close = fn;
      }
      loadURL(url) {
        this.webContents.mainFrame.url = url;
      }
    },
    session: { defaultSession: { setPermissionRequestHandler() {} } },
    ipcMain: {
      handle(channel, fn) {
        handlers.set(channel, fn);
      },
    },
    nativeImage: { createFromBuffer: () => photo },
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (s) => Buffer.from(s),
      decryptString: (b) => b.toString(),
    },
    dialog: {
      showSaveDialog: (_, opt) => ({
        filePath: path.join(dir, opt.defaultPath),
      }),
      showOpenDialog: (_, options) =>
        options.title === "Choose employee photo"
          ? {
              canceled: !chosenPhoto,
              filePaths: chosenPhoto ? [chosenPhoto] : [],
            }
          : options.properties
            ? { filePaths: [dir] }
            : {
                filePaths: [
                  path.join(dir, "Clockdesk-" + dateKey() + ".clock"),
                ],
              },
      showMessageBox: () => ({ response: 1 }),
    },
  };
  const start = async () => {
    bundle("src/main/main.ts", { electron });
    await Promise.resolve();
  };
  await start();
  const call = async (op, data = {}, channel = "clock") => {
    const res = await handlers.get(channel)(
      { sender: win.webContents, senderFrame: win.webContents.mainFrame },
      { op, ...data },
    );
    if (res.error) throw Error(res.error);
    return res.value;
  };
  try {
    await assert.rejects(call("review"));
    const today = dateKey();
    for (const [op, data] of [
      ["virtualIds", { id: "TEST01" }],
      [
        "virtualIdSave",
        { id: "TEST01", fields: { designation: "Test", bloodGroup: "O+" } },
      ],
      ["virtualIdPhoto", { id: "TEST01" }],
      ["personalSummary", { id: "TEST01" }],
      ["personalSave", { id: "TEST01", patch: { aadhaar: "0000" } }],
      ["payrollReview", { month: today.slice(0, 7) }],
    ])
      await assert.rejects(call(op, data), /Sign in again/);
    await assert.rejects(
      call("monthReview", { month: today.slice(0, 7) }),
      /Sign in again/,
    );
    await assert.rejects(
      call("findRecords", { question: "Late arrivals" }, "clock:assist"),
      /Sign in again/,
    );
    assert.deepEqual(await handlers.get("clock:assist")({ sender: {} }, {}), {
      error: "Access denied",
    });
    await assert.rejects(
      call("leavePreview", {
        id: "TEST01",
        day: today,
        until: today,
        kind: "Annual",
      }),
      /Sign in again/,
    );
    await assert.rejects(
      call("report", { employee: "TEST01", day: today, period: "Monthly" }),
      /Sign in again/,
    );
    const auth = { operator: "Office admin", password: "synthetic-only-098" };
    await call("setup", auth);
    await assert.rejects(call("setup", auth));
    const id = "TEST01",
      day = dateKey();
    await call("employee", {
      id,
      name: "Test User",
      phone: "",
      department: "General",
      shift: "Standard",
    });
    await call("employee", {
      id: "T2",
      name: "Test two",
      department: "General",
      shift: "Standard",
      phone: "",
    });
    await assert.rejects(call("manual", { id: "T2", direction: "In" }));
    await assert.rejects(
      call("manual", { id: "T2", direction: "In", reason: "  " }),
    );
    await call("holiday", { day, name: "Test holiday" });
    await call("manual", {
      reason: "Approved cover",
      id: "T2",
      direction: "In",
    });
    await assert.rejects(
      call("manual", { reason: "Approved cover", id: "T2", direction: "In" }),
    );
    await call("enroll", { id });
    await call("lock");
    await assert.rejects(call("enroll", { id }));
    await assert.rejects(
      call("manual", { reason: "Approved cover", id: "T2", direction: "Out" }),
    );
    await assert.rejects(call("scan", { sample: "unknown", direction: "In" }));
    await call("scan", { sample: id, direction: "In" });
    await assert.rejects(call("scan", { sample: id, direction: "In" }));
    await call("login", auth);
    await call("correct", {
      day,
      id,
      arrival: "08:05",
      departure: "18:30",
      reason: "Synthetic test",
    });
    const audit = (await call("review")).audit;
    assert.equal(audit.length, 6);
    assert.equal(audit.at(-1).reason, "Approved cover");
    assert.equal(audit.at(-1).actor, "Office admin");
    assert.equal(
      audit.find((x) => x.action === "Fingerprint enrolled").subject,
      "Test User",
    );
    assert.equal(
      audit.find((x) => x.method === "Simulation" && x.action === "Check-in")
        .actor,
      "Test User",
    );
    assert.equal(audit.find((x) => x.actor === "Unidentified").id, "");
    assert(!JSON.stringify(audit).includes("synthetic:"));
    const result = (
      await call("report", { day, period: "Daily", employee: id })
    )[0];
    assert.equal(result.holiday, "Test holiday");
    assert.equal(result.overtime, 625);

    const filter = { day, period: "Daily" };
    assert.equal(
      (await call("report", { ...filter, employee: id }))[0].worked,
      625,
    );
    for (const ext of ["xlsx", "csv"]) {
      await call(ext, filter);
      assert.ok(
        fs.statSync(path.join(dir, "Attendance-" + day + "." + ext)).size > 50,
      );
    }
    await call("lunch", {
      id,
      day,
      started: day + "T13:00",
      finished: day + "T14:00",
      reason: "Test",
    });
    await call("allowance", { id, year: day.slice(0, 4), amount: 12 });
    await call("rules", {
      minimum: 0,
      allowance: 45,
      half: 240,
      full: 480,
      grace: 0,
    });
    await call("xlsx", { day, period: "Monthly" });
    const book = new (require("exceljs").Workbook)();
    await book.xlsx.readFile(path.join(dir, "Attendance-" + day + ".xlsx"));
    assert.equal(
      book
        .getWorksheet("Monthly register")
        .getCell(2, Number(day.slice(-2)) + 2).value,
      "P",
    );
    const summary = book.getWorksheet("Employee totals");
    assert.equal(summary.getCell("I2").value, 60);
    assert.equal(summary.getCell("J2").value, 15);
    assert.equal(summary.getCell("K2").value, 1);
    await call("external");
    const folder = (await call("review")).externalStatus;
    const target = path.join(folder, day + ".clock"),
      local = path.join(dir, "training-copies", day + ".clock");
    assert.deepEqual(fs.readFileSync(target), fs.readFileSync(local));
    fs.renameSync(folder, folder + "-gone");
    await call("rules", {
      minimum: 5,
      allowance: 45,
      half: 240,
      full: 480,
      grace: 0,
    });
    const offline = await call("review");
    assert.equal(offline.externalStatus, "Unavailable");
    assert.equal(offline.backup, day);
    assert.equal(fs.existsSync(folder), false);
    fs.renameSync(folder + "-gone", folder);
    assert.equal((await call("review")).externalStatus, folder);
    assert.deepEqual(fs.readFileSync(target), fs.readFileSync(local));
    await call("disconnect");
    assert.equal((await call("review")).externalStatus, "");
    assert.ok(fs.existsSync(target));
    const month = day.slice(0, 7);
    await assert.rejects(
      call("personalSave", { id, patch: { aadhaar: "000000000000" } }),
      /consent/,
    );
    await assert.rejects(call("personalSave", { id, patch: { pan: "BAD" } }));
    assert.deepEqual(
      await call("personalSave", {
        id,
        patch: {
          aadhaar: "0000",
          bankAccount: "0000012345",
          ifsc: "TEST0000000",
          branch: "Training Branch",
        },
      }),
      {
        aadhaar: "•••• 0000",
        bankAccount: "•••• 2345",
        ifsc: "TEST0000000",
        branch: "Training Branch",
      },
    );
    await call("personalSave", { id, patch: { branch: "Synthetic Branch" } });
    assert.equal(
      (await call("personalSummary", { id })).bankAccount,
      "•••• 2345",
    );
    assert(!JSON.stringify(await call("review")).includes("0000012345"));
    assert(!JSON.stringify(await call("review")).includes("Synthetic Branch"));
    await call("salaryPlan", {
      plan: {
        grade: "SDE 1",
        effective: month,
        basis: "monthly",
        rate: 4000000,
        components: [
          { name: "Allowance", kind: "earning", basis: "percent", rate: 1000 },
          {
            name: "Overtime",
            kind: "earning",
            basis: "overtimeHours",
            rate: 10000,
          },
          { name: "Deduction", kind: "deduction", basis: "fixed", rate: 50000 },
        ],
      },
    });
    await assert.rejects(
      call("salaryAssign", {
        id,
        effective: month,
        grade: "Missing",
        rate: null,
      }),
      /Choose a salary grade/,
    );
    await call("salaryAssign", {
      id,
      effective: month,
      grade: "SDE 1",
      rate: 5000000,
    });
    await call("salaryAdjust", {
      id,
      month,
      earning: 20000,
      deduction: 10000,
      reason: "Synthetic adjustment",
    });
    const salary = (await call("payrollReview", { month })).employees.find(
      (item) => item.id === id,
    );
    assert.equal(salary.calculation.lines[0].amount, 5000000);
    assert.equal(salary.calculation.lines[1].amount, 500000);
    assert.equal(
      salary.calculation.lines[2].amount,
      Math.round((565 / 60) * 10000),
    );
    assert.equal(salary.calculation.deductions, 60000);
    assert.equal(salary.calculation.net, salary.calculation.gross - 60000);
    const initialCard = (await call("virtualIds", { id }))[0];
    assert.equal(initialCard.id, id);
    assert.equal(initialCard.bloodGroup, "");
    await assert.rejects(
      call("virtualIdSave", {
        id,
        fields: { designation: "Test", bloodGroup: "X+" },
      }),
    );
    await assert.rejects(
      call("virtualIds", { id: "UNKNOWN" }),
      /Employee not found/,
    );
    await call("virtualIdSave", {
      id,
      fields: { designation: "Test Officer", bloodGroup: "O+" },
    });
    const uploaded = await call("virtualIdPhoto", { id });
    assert.equal(uploaded.bloodGroup, "O+");
    assert.equal(
      uploaded.photo,
      Buffer.from([255, 216, 255, 217]).toString("base64"),
    );
    chosenPhoto = "";
    assert.equal(await call("virtualIdPhoto", { id }), null);
    assert.equal((await call("virtualIds", { id }))[0].photo, uploaded.photo);
    chosenPhoto = path.join(dir, "invalid-photo.txt");
    fs.writeFileSync(chosenPhoto, "invalid data");
    await assert.rejects(call("virtualIdPhoto", { id }), /valid JPG or PNG/);
    chosenPhoto = photoPath;
    await call("virtualIdSave", {
      id,
      fields: { designation: "Senior Test Officer", bloodGroup: "AB+" },
    });
    const card = (await call("virtualIds", { id }))[0];
    assert.equal(card.photo, uploaded.photo);
    assert.equal(card.designation, "Senior Test Officer");
    assert.equal(card.bloodGroup, "AB+");
    assert.equal((await call("virtualIds")).length, 2);
    assert(!JSON.stringify(await call("review")).includes(uploaded.photo));
    await call("backup");
    await call("archive", { id });
    assert.equal((await call("review")).audit[0].action, "Fingerprint removed");
    assert.equal(
      (await call("review")).people.find((x) => x.id === id).enrolled,
      0,
    );
    assert.equal(await call("restore"), "restored");
    await assert.rejects(call("review"));
    close();
    await start();
    const dailyCopy = new (require("better-sqlite3"))(
      Buffer.from(
        fs.readFileSync(
          path.join(dir, "training-copies", day + ".clock"),
          "utf8",
        ),
        "base64",
      ),
    );
    assert.equal(
      dailyCopy.prepare("SELECT amount FROM allowances").get().amount,
      12,
    );
    dailyCopy.close();
    await call("login", auth);
    assert.equal(
      (await call("review")).people.find((x) => x.id === id).enrolled,
      1,
    );
    const copy = path.join(dir, "Clockdesk-" + dateKey() + ".clock");
    assert.equal((await call("review")).allowances[0].amount, 12);
    assert.equal(
      (await call("report", { day, employee: id, period: "Daily" }))[0].worked,
      565,
    );
    assert.equal(
      (await call("personalSummary", { id })).branch,
      "Synthetic Branch",
    );
    assert.equal(
      (await call("payrollReview", { month })).employees.find(
        (item) => item.id === id,
      ).calculation.net,
      salary.calculation.net,
    );
    const restoredCard = (await call("virtualIds", { id }))[0];
    assert.equal(restoredCard.photo, uploaded.photo);
    assert.equal(restoredCard.bloodGroup, "AB+");
    await call("virtualIdRemovePhoto", { id });
    assert.equal((await call("virtualIds", { id }))[0].photo, undefined);
    assert.equal(
      (await call("virtualIds", { id }))[0].designation,
      "Senior Test Officer",
    );
    await call("personalSave", { id, patch: { bankAccount: "" } });
    assert.equal(
      (await call("personalSummary", { id })).bankAccount,
      undefined,
    );
    const restoredAudit = (await call("review")).audit;
    assert.equal(restoredAudit.at(-1).actor, "Office admin");
    const legacy = new (require("better-sqlite3"))(
      Buffer.from(fs.readFileSync(copy, "utf8"), "base64"),
    );
    legacy.exec(
      "DROP TABLE event_info;DROP TABLE holiday_work; PRAGMA user_version=2;",
    );
    fs.writeFileSync(copy, legacy.serialize().toString("base64"));
    legacy.close();
    assert.equal(await call("restore"), "restored");
    await call("login", auth);
    assert.equal((await call("review")).audit.at(-1).actor, null);
    assert.deepEqual(await call("personalSummary", { id }), {});
    assert.equal((await call("virtualIds", { id }))[0].bloodGroup, "");
    assert.equal((await call("virtualIds", { id }))[0].photo, undefined);
    assert.equal((await call("payrollReview", { month })).plans.length, 0);
    fs.writeFileSync(copy, "malformed");
    await assert.rejects(call("restore"));
    assert.equal((await call("review")).people.length, 2);
    await call("password", {
      current: auth.password,
      password: "another-example-password",
    });
    await assert.rejects(call("review"));
    await call("login", {
      operator: "Office admin",
      password: "another-example-password",
    });
  } finally {
    close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
const { open } = bundle("src/main/store.ts");
test("30 employees, filtered reporting, calendar and historical assignments", () => {
  const { db, run, report, snapshot, record } = open(":memory:");
  try {
    run("INSERT INTO departments VALUES('Sales')");
    for (let i = 0; i < 30; i++)
      run(
        "INSERT INTO employees VALUES(?,?,?,?,'Standard',1,'2024-01-01')",
        "T" + i,
        "Example " + i,
        "",
        i % 2 ? "Sales" : "General",
      );
    snapshot(true);
    assert.equal(report("2024-01-01", "Weekly").length, 210);
    assert.equal(
      report("2024-02-01", "Monthly", { department: "Sales" }).length,
      435,
    );
    assert.equal(
      report("2024-01-07", "Daily").filter((r) => r.status === "Off").length,
      30,
    );
    run("INSERT INTO holidays VALUES('2024-01-08','Example holiday')");
    record("T1", "2024-01-08", "10:00", "11:40", "Manual", "Synthetic");
    assert.equal(
      report("2024-01-08", "Daily", { employee: "T1" })[0].overtime,
      100,
    );
    run("UPDATE employees SET active=0 WHERE id='T1'");
    snapshot();
    assert.equal(
      report("2024-01-02", "Daily", { employee: "T1" })[0].status,
      "Absent",
    );
    assert.equal(report(dateKey(), "Daily", { employee: "T1" }).length, 0);
  } finally {
    db.close();
  }
});
test("invalid corrections leave original and audit intact", () => {
  const { db, run, record, get, all, snapshot } = open(":memory:");
  try {
    run(
      "INSERT INTO employees VALUES('T','Demo','','General','Standard',1,'2024-01-01')",
    );
    snapshot(true);
    record("T", "2024-01-03", "08:30", null, "Manual", "Open");
    assert.throws(() =>
      record("T", "2024-01-03", "09:30", "08:00", "Manual", "Invalid"),
    );
    assert.throws(() =>
      record("T", "2023-12-01", "09:30", null, "Manual", "Before employment"),
    );
    assert.equal(get("T", "2024-01-03").arrival, "08:30");
    assert.equal(all("SELECT * FROM audit").length, 1);
  } finally {
    db.close();
  }
});
test("v1 upgrade retains punches, shifts and audit across restart", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "migration-")),
    file = path.join(home, "test.db");
  try {
    const Database = require("better-sqlite3"),
      old = new Database(file);
    old.exec(
      fs.readFileSync("src/main/schema.sql", "utf8").split("COMMIT;")[0] +
        "PRAGMA user_version=1;COMMIT;",
    );
    old.exec(
      "INSERT INTO employees VALUES('T','Demo','','General','Standard',1,'2024-01-01');INSERT INTO attendance(id,day,arrival,departure,start,end,rest,source) VALUES('T','2024-01-02','09:12','17:59','09:00','18:00',0,'Manual');INSERT INTO audit(seq,id) VALUES(1,'T')",
    );
    old.close();
    for (let i = 0; i < 2; i++) {
      const { db, report, all } = open(file);
      assert.equal(report("2024-01-02", "Daily")[0].late, 12);
      assert.equal(all("SELECT * FROM audit").length, 1);
      assert.equal(db.pragma("user_version", { simple: true }), 12);
      db.close();
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
function nightOffice() {
  const s = open(":memory:");
  s.run("INSERT INTO shifts VALUES('Night','21:00','06:00','')");
  s.run(
    "INSERT INTO employees VALUES('N','Test Night','','General','Night',1,'2023-01-01')",
  );
  s.snapshot(true);
  return s;
}
test("New Year's Eve check-in closes on Jan 1 and belongs to December", () => {
  const s = nightOffice();
  try {
    s.clock(
      "N",
      "In",
      new Date("2024-12-31T21:00:00"),
      "Manual",
      "Holiday cover",
      "Admin",
      "Desk",
    );
    assert.equal(
      s.dashboard(new Date("2025-01-01T04:00:00")).today[0].date,
      "2024-12-31",
    );
    assert.equal(
      s.dashboard(new Date("2025-01-01T04:00:00")).missing.length,
      0,
    );
    assert.equal(
      s.dashboard(new Date("2025-01-01T06:20:00")).missing.length,
      1,
    );
    s.clock(
      "N",
      "Out",
      new Date("2025-01-01T06:00:00"),
      "Reader",
      "Matched",
      "Test Night",
      "Desk",
    );
    const r = s.report("2024-12-01", "Monthly").at(-1);
    assert.deepEqual(
      [r.worked, r.late, r.early, r.overtime, r.outDate],
      [540, 0, 0, 0, "2025-01-01"],
    );
    assert.equal(s.report("2025-01-01", "Daily")[0].worked, 0);
    assert.throws(() =>
      s.clock(
        "N",
        "Out",
        new Date("2025-01-01T06:02:00"),
        "Reader",
        "Matched",
        "N",
        "Desk",
      ),
    );
    assert.equal(s.all("SELECT * FROM audit").length, 2);
  } finally {
    s.db.close();
  }
});
test("Overnight late, early, overtime, holiday and after-midnight arrival", () => {
  const s = nightOffice();
  try {
    s.record("N", "2024-02-28", "21:10", "05:45", "Manual", "Correction");
    const x = s.report("2024-02-28", "Daily")[0];
    assert.deepEqual([x.worked, x.late, x.early, x.overtime], [515, 10, 15, 0]);
    s.record("N", "2024-02-29", "20:50", "06:30", "Manual", "Correction");
    assert.equal(s.report("2024-02-29", "Daily")[0].overtime, 30);
    s.run("INSERT INTO holidays VALUES('2024-03-01','Holiday')");
    s.record("N", "2024-03-01", "21:00", "06:00", "Manual", "Holiday");
    assert.equal(s.report("2024-03-01", "Daily")[0].overtime, 540);
    s.clock(
      "N",
      "In",
      new Date("2024-03-03T00:30:00"),
      "Reader",
      "Matched",
      "N",
      "Desk",
    );
    s.clock(
      "N",
      "Out",
      new Date("2024-03-03T06:00:00"),
      "Reader",
      "Matched",
      "N",
      "Desk",
    );
    const r = s.report("2024-03-02", "Daily")[0];
    assert.deepEqual(
      [r.inDate, r.outDate, r.worked, r.late],
      ["2024-03-03", "2024-03-03", 330, 210],
    );
    assert.throws(() =>
      s.record("N", "2024-03-04", "21:00", "21:00", "Manual", "Invalid"),
    );
    assert.throws(() =>
      s.run("INSERT INTO shifts VALUES('Bad','21:00','21:00','')"),
    );
  } finally {
    s.db.close();
  }
});
test("v3 constraint upgrade retains prior attendance and holiday links", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "old-db-")),
    file = path.join(home, "old.sqlite");
  try {
    const old = new (require("better-sqlite3"))(file);
    old.exec(
      fs
        .readFileSync("src/main/schema.sql", "utf8")
        .replace("start<>end", "start<end")
        .replace(
          /inDate TEXT[^;]*;/,
          "PRIMARY KEY(day,id),CHECK(departure IS NULL OR departure>arrival));",
        )
        .replace("user_version=12", "user_version=3"),
    );
    old.exec(
      "INSERT INTO employees VALUES('N','Test','','General','Standard',1,'2024-01-01');INSERT INTO attendance VALUES('N','2024-01-01','09:00','17:00','09:00','18:00',1,'Manual');INSERT INTO holiday_work VALUES('2024-01-01','N','Test day')",
    );
    old.close();
    const s = open(file);
    try {
      assert.equal(s.report("2024-01-01", "Daily")[0].holiday, "Test day");
      assert.equal(s.report("2024-01-01", "Daily")[0].worked, 480);
      assert.deepEqual(s.db.pragma("foreign_key_check"), []);
      s.run("INSERT INTO shifts VALUES('Night','21:00','06:00','')");
    } finally {
      s.db.close();
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
test("Lunch across midnight preserves lateness and excludes breaks from work", () => {
  const s = nightOffice();
  try {
    const hit = (direction, time) =>
      s.clock(
        "N",
        direction,
        new Date("2024-02-" + time),
        "Simulation",
        "Matched",
        "Test",
        "local",
      );
    hit("In", "01T21:12");
    hit("Lunch out", "01T23:40");
    assert.equal(s.report("2024-02-01", "Daily")[0].status, "Lunch");
    assert.throws(() => hit("Out", "02T00:05"));
    hit("Lunch in", "02T00:20");
    hit("Lunch out", "02T01:00");
    assert.throws(() => hit("Lunch out", "02T01:00"));
    hit("Lunch in", "02T01:00");
    hit("Out", "02T06:00");
    const row = s.report("2024-02-01", "Daily")[0];
    assert.deepEqual(
      [row.worked, row.breakMinutes, row.late, row.code],
      [488, 40, 12, "P-LA"],
    );
    assert.throws(() =>
      s.record("N", "2024-02-01", "21:12", "23:59", "Manual", "Bad time"),
    );
  } finally {
    s.db.close();
  }
});
test("Leave skips holidays and weekly offs, respects balance, rolls back and refunds", () => {
  const s = nightOffice();
  try {
    s.run("UPDATE assignments SET off='0'");
    s.run("INSERT INTO holidays VALUES('2024-01-08','Demo holiday')");
    const save = (r) =>
      s.manage({ id: "N", reason: "Test", ...r }, "Admin", "local");
    save({ op: "allowance", year: "2024", amount: 1 });
    const booking = {
      op: "leave",
      kind: "Annual",
      day: "2024-01-06",
      until: "2024-01-09",
    };
    const preview = s.previewLeave({ ...booking, id: "N" });
    assert.deepEqual(preview, {
      dates: ["2024-01-06", "2024-01-09"],
      skipped: 2,
      charge: 2,
      remaining: -1,
    });
    assert.deepEqual(s.previewLeave({ ...booking, id: "N", kind: "Unpaid" }), {
      dates: preview.dates,
      skipped: 2,
      charge: 0,
      remaining: 1,
    });
    assert.equal(s.all("SELECT * FROM leaves").length, 0);
    assert.throws(() => save(booking), /Insufficient paid leave/);
    assert.equal(s.all("SELECT * FROM leaves").length, 0);
    save({ ...booking, until: "2024-01-08" });
    assert.throws(
      () => s.previewLeave({ ...booking, id: "N" }),
      /Attendance or leave exists/,
    );
    assert.throws(() =>
      s.record("N", booking.day, "21:00", null, "Manual", "Conflict"),
    );
    assert.deepEqual(
      s
        .report(booking.day, "Monthly")
        .slice(5, 9)
        .map((r) => r.code),
      ["L", "WO", "H", "A"],
    );
    save({ op: "cancelLeave", day: booking.day });
    save({ ...booking, day: "2024-01-09" });
    save({ ...booking, until: booking.day, kind: "Unpaid" });
    assert.equal(s.all("SELECT * FROM leaves").length, 2);
  } finally {
    s.db.close();
  }
});
test("Net day boundaries, overtime break and grace", () => {
  const s = nightOffice();
  try {
    s.run("INSERT INTO rules VALUES('2024-01-01',240,480,10)");
    for (const [d, end, code] of [
      ["01", "01:11", "S"],
      ["02", "01:12", "HD"],
      ["03", "05:12", "P-LA-EL"],
    ]) {
      const day = "2024-01-" + d;
      s.record("N", day, "21:12", end, "Manual", "Test");
      const row = s.report(day, "Daily")[0];
      assert.equal(row.late, 2);
      assert.equal(row.code, code);
    }
    s.record("N", "2024-01-04", "21:00", "07:00", "Manual", "Test");
    s.manage(
      {
        op: "lunch",
        id: "N",
        day: "2024-01-04",
        started: "2024-01-05T05:55",
        finished: "2024-01-05T06:15",
        reason: "Test",
      },
      "Admin",
      "local",
    );
    assert.equal(s.report("2024-01-04", "Daily")[0].overtime, 45);
  } finally {
    s.db.close();
  }
});
test("Zero minimum, immediate return, repeated breaks and overnight excess", () => {
  const s = nightOffice();
  try {
    const day = "2024-02-01";
    const hit = (direction, stamp) =>
      s.clock(
        "N",
        direction,
        new Date("2024-02-" + stamp),
        "Simulation",
        "test",
        "Test",
        "Test",
      );
    hit("In", "01T21:00");
    hit("Lunch out", "01T21:01:03");
    hit("Lunch in", "01T21:01:03");
    hit("Lunch out", "01T22:00:59");
    hit("Lunch in", "01T22:01:00");
    hit("Lunch out", "01T23:30:00");
    const alert = s.dashboard(new Date(day + "T23:31:00")).openBreaks[0];
    assert.equal(alert.returnDue, new Date("2024-02-02T00:29:59").getTime());
    assert.throws(() => hit("In", "01T23:31:00"), /Lunch in/);
    hit("Lunch in", "02T00:40:00");
    assert.equal(s.dashboard().openBreaks.length, 0);
    hit("Out", "02T06:00:00");
    const row = s.report(day, "Daily")[0];
    assert.deepEqual(
      [
        row.breakCount,
        row.breakSeconds,
        row.breakMinutes,
        row.excessMinutes,
        row.worked,
      ],
      [3, 4201, 70, 10, 470],
    );
    const edit = (values) =>
      s.manage(
        { op: "lunch", day, id: "N", reason: "Correction", ...values },
        "Test",
        "Test",
      );
    assert.throws(
      () => edit({ started: day + "T23:40", finished: "2024-02-02T00:00" }),
      /overlap/,
    );
    edit({
      seq: row.breaks[2].seq,
      started: day + "T23:30",
      finished: "2024-02-02T00:30",
    });
    edit({ seq: row.breaks[1].seq, started: "", finished: "" });
    const revised = s.report(day, "Daily")[0];
    assert.deepEqual(
      [revised.breakCount, revised.excessMinutes, revised.worked],
      [2, 0, 480],
    );
  } finally {
    s.db.close();
  }
});
test("Minimum uses elapsed seconds and never closes an early return", () => {
  const s = nightOffice();
  try {
    s.run("INSERT INTO break_rules VALUES('2024-02-01',5,45)");
    const hit = (direction, t) =>
      s.clock(
        "N",
        direction,
        new Date("2024-02-01T" + t),
        "Manual",
        "Test",
        "Test",
        "Test",
      );
    hit("In", "21:00");
    hit("Lunch out", "22:10:58");
    assert.throws(() => hit("Lunch in", "22:15:57"), /Try again in 1 s/);
    assert.throws(() => hit("Out", "22:15:58"), /Lunch in/);
    hit("Lunch in", "22:15:58");
    assert.equal(s.report("2024-02-01", "Daily")[0].breakMinutes, 5);
    assert.throws(
      () =>
        s.manage(
          {
            op: "rules",
            minimum: 46,
            allowance: 45,
            half: 240,
            full: 480,
            grace: 0,
          },
          "A",
          "B",
        ),
      /cannot exceed/,
    );
  } finally {
    s.db.close();
  }
});
test("Legacy v5 lunches migrate exactly once", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "legacy-")),
    file = path.join(home, "old.sqlite");
  try {
    const db = new (require("better-sqlite3"))(file);
    db.exec(
      fs
        .readFileSync("src/main/schema.sql", "utf8")
        .split("CREATE TABLE IF NOT EXISTS breaks(")[0] +
        "PRAGMA user_version=5;COMMIT;",
    );
    db.exec(
      "INSERT INTO employees VALUES('T','Test','','General','Standard',1,'2024-01-01');INSERT INTO attendance VALUES('T','2024-01-01','09:00','18:00','09:00','18:00',0,'Manual',NULL,NULL);INSERT INTO lunches VALUES('2024-01-01','T','2024-01-01T12:00','2024-01-01T13:00')",
    );
    db.close();
    for (let i = 0; i < 2; i++) {
      const s = open(file);
      const row = s.report("2024-01-01", "Daily")[0];
      assert.deepEqual([row.breakCount, row.worked], [1, 480]);
      s.db.close();
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("Month-end review waits for overnight shift end and counts overlapping issues once", () => {
  const { monthReview } = bundle("src/shared/monthReview.ts");
  const night = {
    id: "DEMO01",
    date: "2024-01-31",
    shiftEnd: "06:00",
    overnight: true,
    arrival: "21:00",
    departure: "",
    status: "Lunch",
    returnDue: +new Date("2024-02-01T05:50"),
    leaveType: "",
    excessMinutes: 0,
    late: 0,
    overtime: 0,
    worked: 0,
  };
  const off = {
    ...night,
    id: "DEMO02",
    arrival: "",
    status: "Off",
    returnDue: 0,
  };
  const pending = monthReview([night, off], new Date("2024-02-01T05:45"));
  assert.equal(pending.counts.attention, 0);
  const breakOnly = monthReview([night, off], new Date("2024-02-01T05:55"));
  assert.equal(breakOnly.counts.checkOut, 0);
  assert.equal(breakOnly.counts.breakReturn, 1);
  const ended = monthReview([night, off], new Date("2024-02-01T06:01"));
  assert.deepEqual(
    [
      ended.counts.checkOut,
      ended.counts.breakReturn,
      ended.counts.attention,
      ended.employees,
    ],
    [1, 1, 1, 2],
  );
  assert.deepEqual(ended.rows[1].flags, ["all"]);
});

test("Local assistant grounds summaries, excludes recipient data, and falls back offline", async (t) => {
  const { draftReminder, findRecords, summarizeMonth } = bundle(
    "src/main/assistant.ts",
  );
  const signal = new AbortController().signal;
  let offline = false;
  let placeholder = false;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(new URL(url).hostname, "127.0.0.1");
    assert.equal(options.redirect, "error");
    if (offline) return new Response(null, { status: 503 });
    if (url.endsWith("/api/tags"))
      return Response.json({
        models: [{ name: "qwen3.5:2b-q4_K_M", size: 1024 }],
      });
    const body = JSON.parse(options.body);
    calls.push(body);
    const text = body.format.properties.filter
      ? {
          filter: body.messages[1].content.includes("Alice")
            ? null
            : "checkOut",
        }
      : {
          text: body.messages[1].content.includes("what time you left")
            ? placeholder
              ? "Could you confirm what time you left on [date]?"
              : "Could you confirm when you left?"
            : "Verify missing check-outs before handing over the attendance records.",
        };
    return Response.json({ message: { content: JSON.stringify(text) } });
  });
  const draft = await draftReminder(
    "Demo Recipient",
    "2024-01-31",
    "checkOut",
    signal,
  );
  assert.equal(draft.source, "local-ai");
  assert.match(draft.value, /Demo Recipient.*31 January 2024/);
  assert.doesNotMatch(JSON.stringify(calls[0]), /Demo Recipient/);
  placeholder = true;
  const safeDraft = await draftReminder(
    "Demo Recipient",
    "2024-01-31",
    "checkOut",
    signal,
  );
  assert.equal(safeDraft.source, "built-in");
  assert.doesNotMatch(safeDraft.value, /\[date\]/);
  assert.deepEqual(await findRecords("Who forgot to clock out?", signal), {
    value: "checkOut",
    source: "local-ai",
  });
  assert.equal((await findRecords("Was Alice late?", signal)).value, null);
  assert.equal(
    (await findRecords("Who missed check-out yesterday?", signal)).value,
    null,
  );
  const review = {
    counts: {
      checkOut: 2,
      breakReturn: 0,
      excessBreak: 1,
      late: 3,
      absent: 0,
      leave: 1,
    },
  };
  const summary = await summarizeMonth(review, signal);
  assert.match(summary.value, /2 missing check-outs.*3 late arrivals/);
  assert.equal(summary.source, "local-ai");

  offline = true;
  assert.equal(
    (await draftReminder("Demo Recipient", "2024-01-31", "breakReturn", signal))
      .source,
    "built-in",
  );
  assert.deepEqual(await findRecords("Show late arrivals", signal), {
    value: "late",
    source: "built-in",
  });
  assert.match(
    (await summarizeMonth(review, signal)).value,
    /2 missing check-outs/,
  );
});

test("Payroll calculation bases and attendance rules use integer paise", () => {
  const { calculatePay } = bundle("src/shared/payroll.ts");
  const facts = {
    calendarDays: 31,
    workingDays: 26,
    activeDays: 31,
    payableDays: 20.5,
    payableCalendarDays: 25.5,
    workedMinutes: 9000,
    overtimeMinutes: 90,
    lateMinutes: 35,
    lateDays: 2,
    absentDays: 3,
    halfDays: 2,
    shortDays: 1,
    earlyMinutes: 90,
    excessBreakMinutes: 30,
    unpaidLeaveDays: 1,
    paidLeaveDays: 2,
    incompleteDays: 1,
    pendingDays: 0,
  };
  const plan = {
    grade: "SDE 2",
    effective: "2026-12",
    basis: "working",
    rate: 5200000,
    components: [],
  };
  const assignment = {
    id: "TEST",
    grade: plan.grade,
    effective: plan.effective,
    rate: null,
  };
  assert.equal(calculatePay(plan, assignment, facts).net, 4100000);
  assert.equal(
    calculatePay(
      { ...plan, basis: "calendar", rate: 3100000 },
      assignment,
      facts,
    ).net,
    2550000,
  );
  assert.equal(
    calculatePay({ ...plan, basis: "daily", rate: 200000 }, assignment, facts)
      .net,
    4100000,
  );
  assert.equal(
    calculatePay({ ...plan, basis: "hourly", rate: 30000 }, assignment, facts)
      .net,
    4500000,
  );
  const rules = [
    { name: "OT", kind: "earning", basis: "overtimeHours", rate: 15000 },
    { name: "Late", kind: "deduction", basis: "lateDays", rate: 10000 },
    {
      name: "Unpaid",
      kind: "deduction",
      basis: "unpaidLeaveDays",
      rate: 50000,
    },
  ];
  const result = calculatePay(
    { ...plan, components: rules },
    assignment,
    facts,
  );
  assert.equal(result.gross, 4122500);
  assert.equal(result.deductions, 70000);
  assert.equal(result.net, 4052500);
});

test("Payroll rounds exact half-paise amounts and handles all attendance rule bases", () => {
  const { calculatePay, salaryPlanSchema } = bundle("src/shared/payroll.ts");
  const facts = {
    calendarDays: 31,
    workingDays: 26,
    activeDays: 31,
    payableDays: 20.5,
    payableCalendarDays: 25.5,
    workedMinutes: 9000,
    overtimeMinutes: 90,
    lateMinutes: 35,
    lateDays: 2,
    absentDays: 3,
    halfDays: 2,
    shortDays: 1,
    earlyMinutes: 90,
    excessBreakMinutes: 30,
    unpaidLeaveDays: 1,
    paidLeaveDays: 2,
    incompleteDays: 1,
    pendingDays: 0,
  };
  const plan = {
    grade: "Test",
    effective: "2024-02",
    basis: "working",
    rate: 45,
    components: [],
  };
  const assignment = {
    id: "TEST",
    grade: "Test",
    effective: "2024-02",
    rate: null,
  };
  assert.equal(
    calculatePay(plan, assignment, {
      ...facts,
      workingDays: 10,
      payableDays: 7,
    }).net,
    32,
  );
  for (let days = 1; days <= 31; days++) {
    for (let halves = 0; halves <= days * 2; halves++) {
      for (const rate of [1, 45, 99, 2599999]) {
        const expected = Math.floor((rate * halves + days) / (days * 2));
        assert.equal(
          calculatePay({ ...plan, rate }, assignment, {
            ...facts,
            workingDays: days,
            payableDays: halves / 2,
          }).net,
          expected,
        );
      }
    }
  }
  const rules = [
    { name: "Half days", kind: "deduction", basis: "halfDays", rate: 10000 },
    { name: "Short hours", kind: "deduction", basis: "shortDays", rate: 15000 },
    {
      name: "Unpaid equivalent",
      kind: "deduction",
      basis: "unpaidWorkingDays",
      rate: 10000,
    },
    { name: "Early", kind: "deduction", basis: "earlyHours", rate: 10000 },
    {
      name: "Excess break",
      kind: "deduction",
      basis: "excessBreakHours",
      rate: 10000,
    },
    { name: "Percent", kind: "earning", basis: "percent", rate: 1250 },
  ];
  const result = calculatePay(
    { ...plan, basis: "monthly", rate: 100005, components: rules },
    assignment,
    facts,
  );
  assert.deepEqual(
    result.lines.slice(1).map((line) => line.amount),
    [20000, 15000, 60000, 15000, 5000, 12501],
  );
  assert.equal(result.net, 100005 + 12501 - 115000);
  assert.equal(
    calculatePay({ ...plan, rate: 100000 }, assignment, {
      ...facts,
      workingDays: 0,
      payableDays: 0,
    }).net,
    0,
  );
  const noEmployment = {
    ...facts,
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
  for (const basis of [
    "monthly",
    "employment",
    "working",
    "calendar",
    "daily",
    "hourly",
  ]) {
    assert.equal(
      calculatePay({ ...plan, basis, rate: 4000000 }, assignment, noEmployment)
        .net,
      0,
    );
  }
  assert.equal(
    calculatePay(
      { ...plan, basis: "monthly", rate: 4000000 },
      { ...assignment, rate: 0 },
      facts,
    ).net,
    0,
  );
  for (const rate of [-1, 1.2, Infinity, NaN, 10_000_000_001])
    assert.equal(salaryPlanSchema.safeParse({ ...plan, rate }).success, false);
  assert.equal(
    salaryPlanSchema.safeParse({ ...plan, effective: "2024-13" }).success,
    false,
  );
  assert.equal(
    salaryPlanSchema.safeParse({
      ...plan,
      components: [
        { name: "Invalid", kind: "deduction", basis: "percent", rate: 100001 },
      ],
    }).success,
    false,
  );
});

test("Payroll facts cover leap month, employment boundaries, holidays, leave and incomplete shifts", () => {
  const s = open(":memory:");
  try {
    s.run(
      "INSERT INTO employees VALUES('MID','Synthetic Employee','','General','Standard',1,'2024-02-10')",
    );
    s.snapshot(true);
    s.run("INSERT INTO holidays VALUES('2024-02-14','Synthetic holiday')");
    s.run("INSERT INTO rules VALUES('2024-02-01',240,480,5)");
    s.run("INSERT INTO break_rules VALUES('2024-02-01',0,60)");
    s.run("INSERT INTO allowances VALUES('MID','2024',18)");
    s.manage(
      {
        op: "leave",
        id: "MID",
        day: "2024-02-12",
        until: "2024-02-12",
        kind: "Annual",
        reason: "Training",
      },
      "Admin",
      "test",
    );
    s.manage(
      {
        op: "leave",
        id: "MID",
        day: "2024-02-13",
        until: "2024-02-13",
        kind: "Unpaid",
        reason: "Training",
      },
      "Admin",
      "test",
    );
    s.record("MID", "2024-02-10", "09:12", "18:30", "Simulation");
    s.manage(
      {
        op: "lunch",
        id: "MID",
        day: "2024-02-10",
        started: "2024-02-10T12:00",
        finished: "2024-02-10T13:05",
        reason: "Training",
      },
      "Admin",
      "test",
    );
    s.record("MID", "2024-02-14", "09:00", "12:00", "Simulation");
    s.record("MID", "2024-02-15", "09:00", "13:20", "Simulation");
    s.record("MID", "2024-02-16", "09:00", "12:00", "Simulation");
    s.record("MID", "2024-02-19", "09:00", null, "Simulation");
    s.record("MID", "2024-02-20", "08:55", "18:00", "Simulation");
    s.manage(
      {
        op: "lunch",
        id: "MID",
        day: "2024-02-20",
        started: "2024-02-20T12:00",
        finished: "2024-02-20T12:45",
        reason: "Training",
      },
      "Admin",
      "test",
    );
    s.run(
      "INSERT INTO assignments SELECT id,'2024-02-21',0,name,department,start,end,off FROM assignments WHERE id='MID'",
    );
    s.run("UPDATE employees SET active=0 WHERE id='MID'");
    const actual = s.payrollFacts("2024-02").get("MID");
    assert.deepEqual(actual, {
      calendarDays: 29,
      workingDays: 24,
      activeDays: 11,
      payableDays: 3.5,
      payableCalendarDays: 6.5,
      workedMinutes: 1613,
      overtimeMinutes: 210,
      lateMinutes: 7,
      lateDays: 1,
      absentDays: 1,
      halfDays: 1,
      shortDays: 1,
      earlyMinutes: 640,
      excessBreakMinutes: 5,
      unpaidLeaveDays: 1,
      paidLeaveDays: 1,
      incompleteDays: 1,
      pendingDays: 0,
    });
    assert.equal(s.payrollFacts("2024-03").get("MID").activeDays, 0);
    assert.equal(s.payrollFacts("2024-01").get("MID").activeDays, 0);
    const { payrollStore } = bundle("src/main/payroll.ts");
    const { hasPayrollActivity, calculatePay } = bundle(
      "src/shared/payroll.ts",
    );
    assert.equal(
      calculatePay(
        {
          grade: "Test",
          effective: "2024-02",
          basis: "employment",
          rate: 2900000,
          components: [],
        },
        { id: "MID", grade: "Test", effective: "2024-02", rate: null },
        actual,
      ).net,
      1100000,
    );
    const payroll = payrollStore(s);
    const plan = {
      grade: "Office",
      effective: "2024-02",
      basis: "working",
      rate: 2400000,
      components: [],
    };
    payroll.savePlan(plan);
    assert.throws(
      () => payroll.savePlan({ ...plan, grade: "office" }),
      /already exists/,
    );
    assert.throws(
      () =>
        payroll.adjust({
          id: "MID",
          month: "2024-02",
          earning: 100,
          deduction: 0,
          reason: "Bonus",
        }),
      /Assign a salary grade/,
    );
    payroll.assign({
      id: "MID",
      grade: "Office",
      effective: "2024-02",
      rate: null,
    });
    assert.equal(
      payroll.review("2024-02").employees[0].calculation.net,
      350000,
    );
    payroll.savePlan({
      ...plan,
      effective: "2024-03",
      rate: 3000000,
      basis: "monthly",
    });
    assert.equal(payroll.review("2024-02").plans[0].rate, 2400000);
    assert.equal(payroll.review("2024-03").plans[0].rate, 3000000);
    assert.equal(payroll.review("2024-03").employees[0].calculation.net, 0);
    assert.equal(payroll.review("2024-01").employees[0].calculation, undefined);
    payroll.adjust({
      id: "MID",
      month: "2024-03",
      earning: 0,
      deduction: 10000,
      reason: "Final adjustment",
    });
    const settlement = payroll.review("2024-03").employees[0];
    assert.equal(settlement.calculation.net, -10000);
    assert.equal(hasPayrollActivity(settlement), true);
    payroll.adjust({
      id: "MID",
      month: "2024-03",
      earning: 75000,
      deduction: 0,
      reason: "Final settlement",
    });
    assert.equal(payroll.review("2024-03").employees[0].calculation.net, 75000);
    payroll.adjust({
      id: "MID",
      month: "2024-03",
      earning: 0,
      deduction: 0,
      reason: "",
    });
    assert.equal(
      hasPayrollActivity(payroll.review("2024-03").employees[0]),
      false,
    );
    payroll.assign({
      id: "MID",
      grade: "Office",
      effective: "2024-02",
      rate: 4800000,
    });
    assert.equal(
      payroll.review("2024-02").employees[0].calculation.net,
      700000,
    );
    payroll.assign({
      id: "MID",
      grade: "Office",
      effective: "2024-02",
      rate: null,
    });
    assert.equal(
      payroll.review("2024-02").employees[0].calculation.net,
      350000,
    );
    s.record("MID", "2024-02-19", "09:00", "18:00", "Manual");
    assert.equal(s.payrollFacts("2024-02").get("MID").incompleteDays, 0);
    assert.equal(
      payroll.review("2024-02").employees[0].calculation.net,
      450000,
    );
  } finally {
    s.db.close();
  }
});

test("Overnight hours belong to the shift month and all-off schedules avoid division by zero", () => {
  const s = open(":memory:");
  try {
    s.run("INSERT INTO shifts VALUES('Night','21:00','06:00','0')");
    s.run("INSERT INTO shifts VALUES('Rest','09:00','18:00','0,1,2,3,4,5,6')");
    s.run(
      "INSERT INTO employees VALUES('N','Night staff','','General','Night',1,'2024-02-29')",
    );
    s.run(
      "INSERT INTO employees VALUES('R','Rest staff','','General','Rest',1,'2024-02-01')",
    );
    s.snapshot(true);
    s.record(
      "N",
      "2024-02-29",
      "21:00",
      "07:00",
      "Simulation",
      undefined,
      undefined,
      undefined,
      undefined,
      "2024-02-29",
      "2024-03-01",
    );
    s.manage(
      {
        op: "lunch",
        id: "N",
        day: "2024-02-29",
        started: "2024-02-29T23:30",
        finished: "2024-03-01T00:30",
        reason: "Training",
      },
      "Admin",
      "test",
    );
    const feb = s.payrollFacts("2024-02").get("N");
    const mar = s.payrollFacts("2024-03").get("N");
    assert.equal(feb.workedMinutes, 540);
    assert.equal(feb.overtimeMinutes, 60);
    assert.equal(feb.payableDays, 1);
    assert.equal(mar.workedMinutes, 0);
    assert.equal(mar.overtimeMinutes, 0);
    const rest = s.payrollFacts("2024-02").get("R");
    assert.equal(rest.workingDays, 0);
    assert.equal(rest.payableCalendarDays, 29);
    const { calculatePay } = bundle("src/shared/payroll.ts");
    const plan = {
      grade: "Rest",
      effective: "2024-02",
      basis: "working",
      rate: 3000000,
      components: [],
    };
    const assignment = {
      id: "R",
      grade: "Rest",
      effective: "2024-02",
      rate: null,
    };
    assert.equal(calculatePay(plan, assignment, rest).net, 0);
    assert.equal(
      calculatePay({ ...plan, basis: "calendar" }, assignment, rest).net,
      3000000,
    );
  } finally {
    s.db.close();
  }
});

test("Payroll separates an ordinary in-progress shift from an overdue punch", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-04-10T09:30:00"),
  });
  const s = open(":memory:");
  try {
    s.run(
      "INSERT INTO employees VALUES('DAY','Working today','','General','Standard',1,'2026-04-10')",
    );
    s.snapshot(true);
    s.record("DAY", "2026-04-10", "09:00", null, "Simulation");
    const current = s.payrollFacts("2026-04").get("DAY");
    assert.equal(current.pendingDays, 1);
    assert.equal(current.incompleteDays, 0);
    t.mock.timers.setTime(new Date("2026-04-10T18:01:00").getTime());
    const overdue = s.payrollFacts("2026-04").get("DAY");
    assert.equal(overdue.pendingDays, 0);
    assert.equal(overdue.incompleteDays, 1);
    s.record("DAY", "2026-04-10", "09:00", "18:00", "Manual");
    assert.equal(s.payrollFacts("2026-04").get("DAY").incompleteDays, 0);
    assert.equal(s.payrollFacts("2026-04").get("DAY").payableDays, 1);
  } finally {
    s.db.close();
  }
});

test("Unpunched scheduled shifts count as absences when they end", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-04-10T09:30:00"),
  });
  const s = open(":memory:");
  try {
    s.run("INSERT INTO shifts VALUES('Night','21:00','06:00','0')");
    s.run(
      "INSERT INTO employees VALUES('DAY','Day worker','','General','Standard',1,'2026-04-10')",
    );
    s.run(
      "INSERT INTO employees VALUES('NIGHT','Night worker','','General','Night',1,'2026-04-10')",
    );
    s.snapshot(true);
    const status = (id) =>
      s.report("2026-04-10", "Daily", { employee: id })[0].status;
    assert.equal(status("DAY"), "Pending");
    assert.equal(status("NIGHT"), "Pending");
    t.mock.timers.setTime(new Date("2026-04-10T18:00:00").getTime());
    assert.equal(status("DAY"), "Absent");
    assert.equal(status("NIGHT"), "Pending");
    const facts = s.payrollFacts("2026-04").get("DAY");
    assert.equal(facts.absentDays, 1);
    assert.equal(facts.incompleteDays, 0);
    assert.equal(facts.pendingDays, 0);
    t.mock.timers.setTime(new Date("2026-04-11T05:59:00").getTime());
    assert.equal(status("NIGHT"), "Pending");
    t.mock.timers.setTime(new Date("2026-04-11T06:00:00").getTime());
    assert.equal(status("NIGHT"), "Absent");
    assert.equal(s.payrollFacts("2026-04").get("NIGHT").absentDays, 1);
  } finally {
    s.db.close();
  }
});

test("Shift-based attendance markers and undertime follow each employee's schedule", () => {
  const s = open(":memory:");
  try {
    s.run("INSERT INTO shifts VALUES('Early','08:00','17:00','0')");
    s.run(
      "INSERT INTO employees VALUES('REG','Regular','','General','Standard',1,'2024-02-01')",
    );
    s.run(
      "INSERT INTO employees VALUES('EARLY','Early','','General','Early',1,'2024-02-01')",
    );
    s.snapshot(true);
    s.run("INSERT INTO rules VALUES('2024-02-01',240,480,5)");
    s.run("INSERT INTO break_rules VALUES('2024-02-01',0,60)");
    for (const id of ["REG", "EARLY"])
      s.record(id, "2024-02-01", "09:12", "17:50", "Simulation");
    const rows = s.report("2024-02-01", "Daily");
    const regular = rows.find((x) => x.id === "REG"),
      early = rows.find((x) => x.id === "EARLY");
    assert.deepEqual(
      [
        regular.code,
        regular.late,
        regular.early,
        regular.scheduledMinutes,
        regular.undertime,
      ],
      ["P-LA-EL", 7, 10, 480, 0],
    );
    assert.deepEqual(
      [early.code, early.late, early.early, early.overtime],
      ["P-LA", 67, 0, 50],
    );
    s.record("REG", "2024-02-02", "09:00", "17:00", "Simulation");
    s.manage(
      {
        op: "lunch",
        id: "REG",
        day: "2024-02-02",
        started: "2024-02-02T12:00",
        finished: "2024-02-02T13:00",
        reason: "Training",
      },
      "Admin",
      "test",
    );
    const short = s.report("2024-02-02", "Daily", { employee: "REG" })[0];
    assert.equal(short.early, 60);
    assert.equal(short.undertime, 60);
    s.record("REG", "2024-02-04", "09:00", "12:00", "Simulation");
    const off = s.report("2024-02-04", "Daily", { employee: "REG" })[0];
    assert.deepEqual(
      [off.overtime, off.undertime, off.late, off.early],
      [180, 0, 0, 0],
    );
    const { monthReview } = bundle("src/shared/monthReview.ts");
    const review = monthReview(
      [...rows, short, off],
      new Date("2024-02-05T12:00"),
    );
    assert.equal(review.counts.early, 2);
    assert.equal(review.counts.undertime, 1);
  } finally {
    s.db.close();
  }
});

test("Daily pay allocates every configured rule and reconciles to monthly totals", () => {
  const s = open(":memory:");
  try {
    const {
      calculatePay,
      calculateDailyPay,
      breakdownMatches,
      allocationTotals,
      componentBases,
      payBases,
    } = bundle("src/shared/payroll.ts");
    const month = "2024-02";
    s.run(
      "INSERT INTO employees VALUES('DAILY','Synthetic Daily','','General','Standard',1,'2024-02-10')",
    );
    s.snapshot(true);
    s.run("INSERT INTO rules VALUES('2024-02-01',240,480,5)");
    s.run("INSERT INTO break_rules VALUES('2024-02-01',0,60)");
    s.run("INSERT INTO holidays VALUES('2024-02-14','Synthetic holiday')");
    s.run("INSERT INTO allowances VALUES('DAILY','2024',18)");
    s.record("DAILY", "2024-02-10", "09:12", "18:30", "Simulation");
    s.manage(
      {
        op: "lunch",
        id: "DAILY",
        day: "2024-02-10",
        started: "2024-02-10T12:00:00",
        finished: "2024-02-10T13:05:00",
        reason: "Training",
      },
      "Admin",
      "test",
    );
    s.record("DAILY", "2024-02-14", "09:00", "12:00", "Simulation");
    s.record("DAILY", "2024-02-15", "09:00", "13:20", "Simulation");
    s.record("DAILY", "2024-02-16", "09:00", "12:00", "Simulation");
    for (const [day, kind] of [
      ["2024-02-12", "Annual"],
      ["2024-02-13", "Unpaid"],
    ])
      s.manage(
        { op: "leave", id: "DAILY", day, until: day, kind, reason: "Training" },
        "Admin",
        "test",
      );
    s.run(
      "INSERT INTO assignments SELECT id,'2024-02-21',0,name,department,start,end,off FROM assignments WHERE id='DAILY'",
    );
    s.run("UPDATE employees SET active=0 WHERE id='DAILY'");
    const { facts, days } = s.payrollAttendance(month).get("DAILY");
    const assignment = {
      id: "DAILY",
      grade: "Sample",
      effective: month,
      rate: null,
    };
    const adjustment = {
      id: "DAILY",
      month,
      earning: 251,
      deduction: 93,
      reason: "Bonus adjustment",
    };
    const components = Object.keys(componentBases).map((basis, index) => ({
      name: basis,
      kind: index % 2 ? "deduction" : "earning",
      basis,
      rate: basis === "percent" ? 375 : 137 + index,
    }));
    for (const basis of Object.keys(payBases)) {
      const plan = {
        grade: "Sample",
        effective: month,
        basis,
        rate: 100003,
        components,
      };
      const result = calculatePay(plan, assignment, facts, adjustment);
      const daily = calculateDailyPay(plan, facts, days, result);
      assert(breakdownMatches(result, daily), basis);
      assert.equal(daily.days.length, 11);
      assert.equal(
        daily.days.find((row) => row.date === "2024-02-12").status,
        "Annual leave",
      );
      assert.equal(
        daily.days.find((row) => row.date === "2024-02-14").status,
        "Holiday work",
      );
      for (const line of result.lines.slice(1)) {
        const allocated = [...daily.days, daily.monthly]
          .flatMap((row) => row.items)
          .filter((item) => item.name === line.name && item.kind === line.kind)
          .reduce((sum, item) => sum + item.amount, 0);
        assert.equal(allocated, line.amount, basis + " " + line.name);
      }
      assert.equal(
        [...daily.days, daily.monthly].reduce(
          (sum, row) => sum + allocationTotals(row).net,
          0,
        ),
        result.net,
      );
      assert.equal(
        daily.monthly.items.some(
          (item) => item.name === "Bonus adjustment" && item.kind === "earning",
        ),
        true,
      );
      if (basis === "monthly") {
        assert(daily.monthly.base > 0);
        assert.equal(daily.days[0].base, Math.round(plan.rate / 29));
      } else {
        assert.equal(daily.monthly.base, 0);
      }
      if (basis === "daily") {
        assert.equal(
          daily.days.find((row) => row.date === "2024-02-12").base,
          plan.rate,
        );
        assert.equal(
          daily.days.find((row) => row.date === "2024-02-13").base,
          0,
        );
        assert.equal(
          daily.days.find((row) => row.date === "2024-02-15").base,
          Math.round(plan.rate / 2),
        );
      }
      assert(daily.days[0].items.some((item) => item.name === "lateHours"));
      assert(daily.days[0].items.some((item) => item.name === "overtimeHours"));
    }
  } finally {
    s.db.close();
  }
});

test("Approved daily allocation is frozen and legacy approvals can be reconstructed only when facts match", () => {
  const s = open(":memory:");
  try {
    const { payrollStore } = bundle("src/main/payroll.ts");
    const payroll = payrollStore(s);
    const month = "2024-02";
    s.run(
      "INSERT INTO employees VALUES('P','Synthetic Person','','General','Standard',1,'2024-02-28')",
    );
    s.snapshot(true);
    payroll.savePlan({
      grade: "Daily",
      effective: month,
      basis: "daily",
      rate: 100000,
      components: [
        { name: "Late", kind: "deduction", basis: "lateDays", rate: 10000 },
      ],
    });
    payroll.assign({ id: "P", grade: "Daily", effective: month, rate: null });
    s.record("P", "2024-02-28", "09:12", "18:30", "Simulation");
    s.record("P", "2024-02-29", "09:00", "18:00", "Simulation");
    const fresh = payroll.approve(month, "Admin");
    const saved = fresh.employees[0].dailyBreakdown;
    assert.equal(saved.days[0].base, 100000);
    assert.deepEqual(saved.days[0].items, [
      { name: "Late", kind: "deduction", amount: 10000 },
    ]);
    const snapshot = JSON.parse(
      s.all("SELECT snapshot FROM payroll_approvals WHERE month=?", month)[0]
        .snapshot,
    );
    delete snapshot.employees[0].dailyBreakdown;
    s.run(
      "UPDATE payroll_approvals SET snapshot=? WHERE month=?",
      JSON.stringify(snapshot),
      month,
    );
    let legacy = payroll.review(month).employees[0];
    assert.equal(legacy.dailyBreakdownReconstructed, true);
    assert.deepEqual(legacy.dailyBreakdown, saved);
    s.record("P", "2024-02-28", "09:00", "12:00", "Manual");
    legacy = payroll.review(month).employees[0];
    assert.equal(legacy.dailyBreakdown, undefined);
    assert.deepEqual(legacy.calculation, fresh.employees[0].calculation);
    snapshot.employees[0].dailyBreakdown = saved;
    s.run(
      "UPDATE payroll_approvals SET snapshot=? WHERE month=?",
      JSON.stringify(snapshot),
      month,
    );
    assert.deepEqual(payroll.review(month).employees[0].dailyBreakdown, saved);
  } finally {
    s.db.close();
  }
});

test("Final salary can waive attendance deductions while preserving other deductions and approved history", () => {
  const s = open(":memory:");
  try {
    const { payrollStore } = bundle("src/main/payroll.ts");
    const { makeSalarySlip } = bundle("src/shared/salarySlip.ts");
    const { allocationTotals } = bundle("src/shared/payroll.ts");
    const payroll = payrollStore(s);
    const month = "2024-01",
      id = "WAIVE";
    s.run(
      "INSERT INTO employees VALUES('WAIVE','Synthetic Person','','General','Standard',1,'2024-01-31')",
    );
    s.snapshot(true);
    s.record(id, "2024-01-31", "09:15", "18:15", "Simulation");
    payroll.savePlan({
      grade: "Waiver grade",
      effective: month,
      basis: "monthly",
      rate: 2000000,
      components: [
        { name: "Travel", kind: "earning", basis: "fixed", rate: 100000 },
        {
          name: "Late arrival",
          kind: "deduction",
          basis: "lateDays",
          rate: 15000,
        },
        {
          name: "Fixed deduction",
          kind: "deduction",
          basis: "fixed",
          rate: 5000,
        },
      ],
    });
    payroll.assign({ id, grade: "Waiver grade", effective: month, rate: null });
    const item = { month, id, net: 2300000, reason: "Full salary" };
    payroll.setNetOverride(item);
    let employee = payroll.review(month).employees[0];
    assert.equal(employee.calculation.deductions, 20000);
    assert.equal(employee.calculation.gross, 2320000);
    payroll.setNetOverride({ ...item, waiveAttendanceDeductions: true });
    employee = payroll.review(month).employees[0];
    assert.equal(employee.calculation.deductions, 5000);
    assert.equal(employee.calculation.gross, 2305000);
    assert.equal(employee.calculation.net, 2300000);
    const late = employee.calculation.lines.find(
      (line) => line.name === "Late arrival",
    );
    assert.equal(late.waivedAmount, 15000);
    assert.equal(late.amount, 0);
    assert.equal(
      employee.dailyBreakdown.days[0].items.some(
        (line) => line.name === "Late arrival",
      ),
      false,
    );
    assert.equal(
      [...employee.dailyBreakdown.days, employee.dailyBreakdown.monthly].reduce(
        (sum, row) => sum + allocationTotals(row).net,
        0,
      ),
      2300000,
    );
    const report = payroll.review(month);
    const slip = makeSalarySlip(month, report, employee);
    assert.equal(
      slip.lines.find((line) => line.name === "Late arrival").type,
      "Waived deduction",
    );
    assert.equal(
      slip.lines.find((line) => line.name === "Late arrival").amount,
      "₹0.00 (₹150.00 waived)",
    );
    payroll.setNetOverride({ ...item, waiveAttendanceDeductions: false });
    assert.equal(
      payroll.review(month).employees[0].calculation.deductions,
      20000,
    );
    payroll.setNetOverride({ ...item, waiveAttendanceDeductions: true });
    payroll.setNetOverride({ ...item, net: null });
    assert.equal(s.all("SELECT * FROM salary_deduction_waivers").length, 0);
    assert.equal(payroll.review(month).employees[0].calculation.net, 2080000);
    payroll.setNetOverride({ ...item, waiveAttendanceDeductions: true });
    const approved = payroll.approve(month, "Training Admin");
    assert.equal(
      approved.employees[0].netOverride.waiveAttendanceDeductions,
      true,
    );
    assert.equal(
      approved.employees[0].calculation.lines.find(
        (line) => line.name === "Late arrival",
      ).waivedAmount,
      15000,
    );
    s.record(id, "2024-01-31", "09:00", "18:00", "Manual");
    assert.deepEqual(
      payroll.review(month).employees[0].calculation,
      approved.employees[0].calculation,
    );
    assert.throws(
      () =>
        payroll.setNetOverride({ ...item, waiveAttendanceDeductions: false }),
      /locked/,
    );
  } finally {
    s.db.close();
  }
});

test("Firm payroll approvals isolate locked salaries, payment queues and accounting journals", async () => {
  const s = open(":memory:");
  try {
    const { payrollStore } = bundle("src/main/payroll.ts");
    const { payrollPaymentWorkbook, payrollAccountingWorkbook } = bundle(
      "src/main/payrollFinanceDocuments.ts",
    );
    const payroll = payrollStore(s),
      month = "2024-02";
    s.run("INSERT INTO firms VALUES('second','Second Firm')");
    for (const [id, firmId] of [
      ["A", "main"],
      ["B", "second"],
    ]) {
      s.run(
        "INSERT INTO employees VALUES(?,?,'' ,'General','Standard',1,'2024-02-29')",
        id,
        "Synthetic " + id,
      );
      s.snapshot(true);
      s.run(
        "INSERT INTO firm_assignments VALUES(?,?,?) ON CONFLICT(id,effective) DO UPDATE SET firmId=excluded.firmId",
        id,
        "2024-02-29",
        firmId,
      );
      s.record(id, "2024-02-29", "09:00", "18:00", "Simulation");
    }
    payroll.savePlan({
      grade: "Grade",
      effective: month,
      basis: "monthly",
      rate: 110000,
      components: [
        {
          name: "Other deduction",
          kind: "deduction",
          basis: "fixed",
          rate: 10000,
        },
      ],
    });
    payroll.assign({ id: "A", grade: "Grade", effective: month, rate: null });
    assert.throws(
      () => payroll.approve(month, "Admin", "second"),
      /Assign salary grades/,
    );
    const approved = payroll.approve(month, "Admin", "main");
    assert.equal(approved.approval.firmId, "main");
    assert.deepEqual(
      approved.employees.map((e) => e.id),
      ["A"],
    );
    assert.equal(approved.employees[0].calculation.net, 100000);
    const partial = payroll.review(month);
    assert.equal(partial.approval, undefined);
    assert.equal(
      partial.employees.find((e) => e.id === "A").approval.firmId,
      "main",
    );
    assert.equal(
      partial.employees.find((e) => e.id === "B").approval,
      undefined,
    );
    assert.throws(() => payroll.approve(month, "Admin"), /remaining firms/);
    assert.throws(
      () =>
        payroll.assign({
          id: "A",
          grade: "Grade",
          effective: month,
          rate: 50000,
        }),
      /locked/,
    );
    assert.throws(
      () =>
        payroll.adjust({
          id: "A",
          month,
          earning: 0,
          deduction: 0,
          reason: "Reset",
        }),
      /locked/,
    );
    assert.throws(
      () => payroll.setNetOverride({ id: "A", month, net: 0, reason: "Reset" }),
      /locked/,
    );
    const bankReads = [];
    const workbook = payrollPaymentWorkbook(month, partial, (id) => {
      bankReads.push(id);
      return { bankAccount: "0000123456", ifsc: "TEST0000001" };
    });
    assert.deepEqual(bankReads, ["A"]);
    const queue = workbook.getWorksheet("Bank transfer queue");
    assert.equal(queue.getCell("D2").value, "0000123456");
    assert.equal(queue.getCell("H2").value, 1000);
    assert.equal(queue.rowCount, 2);
    const finance = payrollAccountingWorkbook(month, partial);
    const summary = finance.getWorksheet("Firm summary");
    assert.equal(summary.getCell("A2").value, "Main Office");
    assert.deepEqual(
      [
        summary.getCell("C2").value,
        summary.getCell("D2").value,
        summary.getCell("E2").value,
        summary.getCell("G2").value,
      ],
      [1100, 100, 1000, 1000],
    );
    const journal = finance.getWorksheet("Payroll journal");
    assert.equal(journal.getCell("E5").value, journal.getCell("F5").value);
    payroll.savePlan({
      grade: "Grade",
      effective: month,
      basis: "monthly",
      rate: 210000,
      components: [],
    });
    payroll.assign({ id: "B", grade: "Grade", effective: month, rate: null });
    assert.equal(
      payroll.review(month, "main").employees[0].calculation.net,
      100000,
    );
    assert.equal(
      payroll.review(month, "second").employees[0].calculation.net,
      210000,
    );
    const payment = {
      id: "B",
      month,
      paidDate: dateKey(),
      method: "Bank transfer",
      reference: "TEST-B",
    };
    assert.throws(
      () => payroll.recordPayment(payment, "Admin"),
      /approved payroll/,
    );
    payroll.approve(month, "Admin", "second");
    payroll.recordPayment(payment, "Admin");
    payroll.recordPayment(
      { ...payment, id: "A", reference: "TEST-A" },
      "Admin",
    );
    const both = payroll.review(month);
    assert.equal(both.employees.length, 2);
    assert.equal(
      both.employees.find((e) => e.id === "A").payment.reference,
      "TEST-A",
    );
    assert.equal(
      both.employees.find((e) => e.id === "B").payment.reference,
      "TEST-B",
    );
    payroll.clearPayment(month, "A");
    assert.equal(
      payroll.review(month, "second").employees[0].payment.reference,
      "TEST-B",
    );
    const register = payrollPaymentWorkbook(
      month,
      payroll.review(month),
      () => ({}),
    );
    assert.equal(
      register.getWorksheet("Missing bank details").getCell("B2").value,
      "A",
    );
    s.run("UPDATE firms SET name='Renamed Main' WHERE id='main'");
    assert.equal(payroll.review(month, "main").scope.name, "Main Office");
    const exported = payrollAccountingWorkbook(month, payroll.review(month));
    const loaded = new (require("exceljs").Workbook)();
    await loaded.xlsx.load(await exported.xlsx.writeBuffer());
    const total = loaded.getWorksheet("Firm summary").lastRow;
    assert.deepEqual(
      [total.getCell(5).value, total.getCell(6).value, total.getCell(7).value],
      [3100, 2100, 1000],
    );
    const journalTotal = loaded.getWorksheet("Payroll journal").lastRow;
    assert.equal(journalTotal.getCell(5).value, journalTotal.getCell(6).value);
    assert.throws(() => payroll.approve(month, "Admin", "main"), /locked/);
    assert.equal(
      s.all("SELECT count(*) n FROM firm_payroll_approvals")[0].n,
      2,
    );
  } finally {
    s.db.close();
  }
});

test("Final payroll approval rejects incomplete runs and freezes historical salary values", () => {
  const s = open(":memory:");
  try {
    const { payrollStore } = bundle("src/main/payroll.ts");
    const { paymentStatus } = bundle("src/shared/payroll.ts");
    const payroll = payrollStore(s);
    const month = "2024-01";
    const plan = {
      grade: "Grade 1",
      effective: month,
      basis: "monthly",
      rate: 4000000,
      components: [
        { name: "Allowance", kind: "earning", basis: "fixed", rate: 100000 },
      ],
    };
    assert.throws(
      () => payroll.approve(dateKey().slice(0, 7), "Admin"),
      /month ends/,
    );
    assert.throws(() => payroll.approve(month, "Admin"), /no employees/);
    s.run(
      "INSERT INTO employees VALUES('ONE','Synthetic One','','General','Standard',1,'2024-01-31')",
    );
    s.run(
      "INSERT INTO employees VALUES('ZERO','Synthetic Zero','','General','Standard',1,'2024-01-31')",
    );
    s.snapshot(true);
    s.record("ONE", "2024-01-31", "09:00", null, "Simulation");
    s.record("ZERO", "2024-01-31", "09:00", "18:00", "Simulation");
    assert.throws(
      () => payroll.approve(month, "Admin"),
      /Assign salary grades/,
    );
    payroll.savePlan(plan);
    payroll.savePlan({ ...plan, grade: "Zero grade", rate: 0, components: [] });
    payroll.assign({
      id: "ONE",
      grade: plan.grade,
      effective: month,
      rate: null,
    });
    payroll.assign({
      id: "ZERO",
      grade: "Zero grade",
      effective: month,
      rate: null,
    });
    assert.throws(
      () => payroll.approve(month, "Admin"),
      /incomplete attendance/,
    );
    s.record("ONE", "2024-01-31", "09:00", "18:00", "Manual");
    payroll.adjust({
      id: "ONE",
      month,
      earning: 0,
      deduction: 5000000,
      reason: "Synthetic adjustment",
    });
    assert.throws(() => payroll.approve(month, "Admin"), /exceeding gross/);
    payroll.adjust({
      id: "ONE",
      month,
      earning: 0,
      deduction: 100000,
      reason: "Sample deduction",
    });
    const payment = {
      id: "ONE",
      month,
      paidDate: dateKey(),
      method: "Bank transfer",
      reference: "SYNTH-001",
    };
    assert.throws(
      () => payroll.recordPayment(payment, "Admin"),
      /Approve payroll/,
    );
    const frozen = payroll.approve(month, "Admin");
    assert.equal(frozen.approval.approvedBy, "Admin");
    assert.equal(
      frozen.employees.find((x) => x.id === "ONE").calculation.net,
      4000000,
    );
    assert.equal(
      paymentStatus(
        frozen.employees.find((x) => x.id === "ZERO"),
        true,
      ),
      "No amount due",
    );
    assert.throws(() => payroll.approve(month, "Admin"), /locked/);
    assert.throws(() => payroll.savePlan({ ...plan, rate: 100 }), /locked/);
    assert.throws(
      () =>
        payroll.assign({
          id: "ONE",
          grade: "Zero grade",
          effective: month,
          rate: null,
        }),
      /locked/,
    );
    assert.throws(
      () =>
        payroll.adjust({
          id: "ONE",
          month,
          earning: 1,
          deduction: 0,
          reason: "Test",
        }),
      /locked/,
    );
    s.record("ONE", "2024-01-31", "09:00", "12:00", "Manual");
    s.run("UPDATE employees SET name='Renamed employee' WHERE id='ONE'");
    payroll.savePlan({ ...plan, effective: "2024-02", rate: 5000000 });
    assert.equal(
      payroll.review("2024-02").plans.find((x) => x.grade === plan.grade).rate,
      5000000,
    );
    assert.deepEqual(payroll.review(month).employees, frozen.employees);
    assert.throws(
      () =>
        payroll.recordPayment({ ...payment, paidDate: "2099-12-31" }, "Admin"),
      /future/,
    );
    assert.throws(
      () => payroll.recordPayment({ ...payment, id: "ZERO" }, "Admin"),
      /No amount is due/,
    );
    assert.throws(
      () => payroll.recordPayment({ ...payment, id: "UNKNOWN" }, "Admin"),
      /not included/,
    );
    payroll.recordPayment(payment, "Admin");
    assert.equal(
      paymentStatus(
        payroll.review(month).employees.find((x) => x.id === "ONE"),
        true,
      ),
      "Paid",
    );
    payroll.recordPayment(
      { ...payment, method: "Cash", reference: "SYNTH-002" },
      "Second admin",
    );
    assert.equal(
      payroll.review(month).employees.find((x) => x.id === "ONE").payment
        .reference,
      "SYNTH-002",
    );
    assert.equal(s.all("SELECT count(*) n FROM payroll_payments")[0].n, 1);
    payroll.clearPayment(month, "ONE");
    assert.equal(
      paymentStatus(
        payroll.review(month).employees.find((x) => x.id === "ONE"),
        true,
      ),
      "Unpaid",
    );
    assert.throws(() => payroll.clearPayment(month, "ONE"), /No payment/);
  } finally {
    s.db.close();
  }
});

test("Approved payroll Excel, salary slips, payment status and backups work through authenticated IPC", async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "payroll-final-"));
  let win,
    close,
    cancelApproval = false,
    cancelExport = false,
    printedHtml = "",
    printerDestroyed = 0;
  const handlers = new Map();
  const electron = {
    app: {
      requestSingleInstanceLock: () => true,
      whenReady: () => Promise.resolve(),
      getPath: () => profile,
      quit() {},
    },
    BrowserWindow: class {
      constructor(options) {
        this.hidden = options.show === false;
        if (!this.hidden) win = this;
        this.webContents = {
          on() {},
          setWindowOpenHandler() {},
          mainFrame: {},
          printToPDF: async () => Buffer.from("%PDF-1.4 synthetic fixture"),
        };
      }
      on(_, fn) {
        if (!this.hidden) close = fn;
      }
      async loadURL(url) {
        if (this.hidden)
          printedHtml = decodeURIComponent(url.slice(url.indexOf(",") + 1));
        else this.webContents.mainFrame.url = url;
      }
      destroy() {
        if (this.hidden) printerDestroyed++;
      }
    },
    session: { defaultSession: { setPermissionRequestHandler() {} } },
    ipcMain: {
      handle(channel, fn) {
        handlers.set(channel, fn);
      },
    },
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (s) => Buffer.from(s),
      decryptString: (b) => b.toString(),
    },
    dialog: {
      showSaveDialog: (_, options) =>
        cancelExport
          ? {}
          : { filePath: path.join(profile, options.defaultPath) },
      showMessageBox: (_, options) => ({
        response:
          options.message.startsWith("Approve and lock") && cancelApproval
            ? 0
            : 1,
      }),
      showOpenDialog: () => ({
        filePaths: [path.join(profile, "Clockdesk-" + dateKey() + ".clock")],
      }),
    },
  };
  const auth = {
    operator: "Office admin",
    password: "synthetic-payroll-password",
  };
  const month = "2024-01",
    id = "PAY01";
  const call = async (op, data = {}) => {
    const res = await handlers.get("clock")(
      { sender: win.webContents, senderFrame: win.webContents.mainFrame },
      { op, ...data },
    );
    if (res.error) throw Error(res.error);
    return res.value;
  };
  try {
    bundle("src/main/main.ts", { electron });
    await Promise.resolve();
    for (const op of [
      "payrollApprove",
      "payrollExcel",
      "payrollSlip",
      "payrollClearPayment",
    ]) {
      await assert.rejects(
        call(op, { month, id, reason: "Synthetic correction" }),
        /Sign in again/,
      );
    }
    await assert.rejects(
      call("salaryNetOverride", { month, id, net: 1, reason: "Synthetic" }),
      /Sign in again/,
    );
    await assert.rejects(
      call("firm", { name: "Synthetic Firm" }),
      /Sign in again/,
    );
    await call("setup", auth);
    await call("firm", { name: "Synthetic <Firm>" });
    const firm = (await call("review")).firms.find(
      (x) => x.name === "Synthetic <Firm>",
    );
    assert(firm);
    await assert.rejects(
      call("firm", { name: "synthetic <firm>" }),
      /already exists/,
    );
    await call("employee", {
      id,
      name: "Test <Employee>",
      department: "General",
      shift: "Standard",
      phone: "",
      joined: "2024-01-31",
      firmId: firm.id,
    });
    assert.equal(
      (await call("review")).people.find((x) => x.id === id).firm,
      "Synthetic <Firm>",
    );
    await assert.rejects(
      call("deleteFirm", { id: firm.id }),
      /employee history/,
    );
    await call("correct", {
      id,
      day: "2024-01-31",
      arrival: "09:00",
      departure: "18:00",
      reason: "Synthetic payroll",
    });
    await call("salaryPlan", {
      plan: {
        grade: "Test grade",
        effective: month,
        basis: "monthly",
        rate: 4000000,
        components: [
          {
            name: "Sample deduction",
            kind: "deduction",
            basis: "fixed",
            rate: 100000,
          },
        ],
      },
    });
    await call("salaryAssign", {
      id,
      effective: month,
      grade: "Test grade",
      rate: null,
    });
    await call("salaryNetOverride", {
      month,
      id,
      net: 4100000,
      reason: "Synthetic bonus override",
    });
    let adjusted = (await call("payrollReview", { month })).employees[0];
    assert.equal(adjusted.calculation.net, 4100000);
    assert.equal(adjusted.calculation.lines.at(-1).amount, 200000);
    assert.equal(adjusted.dailyBreakdown.monthly.items.at(-1).amount, 200000);
    await call("salaryNetOverride", {
      month,
      id,
      net: 3800000,
      reason: "Synthetic deduction override",
    });
    adjusted = (await call("payrollReview", { month })).employees[0];
    assert.equal(adjusted.calculation.net, 3800000);
    assert.equal(adjusted.calculation.lines.at(-1).kind, "deduction");
    await call("salaryNetOverride", {
      month,
      id,
      net: null,
      reason: "Restore calculation",
    });
    cancelExport = true;
    assert.equal(await call("payrollExcel", { month }), undefined);
    cancelExport = false;
    assert.equal(await call("payrollExcel", { month }), "saved");
    assert.ok(
      fs.existsSync(path.join(profile, "Payroll-" + month + "-Draft.xlsx")),
    );
    const { makeSalarySlip } = bundle("src/shared/salarySlip.ts");
    const draftReview = await call("payrollReview", { month });
    const draftSlip = makeSalarySlip(
      month,
      draftReview,
      draftReview.employees[0],
    );
    assert.equal(draftSlip.status, "Draft salary calculation");
    assert.equal(draftSlip.firm, "Synthetic <Firm>");
    assert.equal(draftSlip.totals.at(-1)[1], "₹39,000.00");
    assert.ok(draftSlip.draftNotice);
    assert.equal(
      draftSlip.metadata.find(([label]) => label === "Employee")[1],
      "Test <Employee>",
    );
    assert.equal(await call("payrollSlip", { month, id }), "saved");
    assert.match(printedHtml, /Draft salary calculation/);
    assert.match(printedHtml, /Synthetic &lt;Firm&gt;/);
    for (const line of draftSlip.lines)
      assert.ok(printedHtml.includes(line.amount));
    for (const [, value] of draftSlip.totals)
      assert.ok(printedHtml.includes(value));
    assert.match(printedHtml, /Test &lt;Employee&gt;/);
    assert.doesNotMatch(printedHtml, /Test <Employee>/);
    assert.equal(printerDestroyed, 1);
    cancelApproval = true;
    assert.equal(await call("payrollApprove", { month }), undefined);
    assert.equal((await call("payrollReview", { month })).approval, undefined);
    cancelApproval = false;
    assert.equal(await call("payrollApprove", { month }), "approved");
    const locked = await call("payrollReview", { month });
    assert.equal(locked.employees[0].calculation.net, 3900000);
    assert.equal(locked.employees[0].firm, "Synthetic <Firm>");
    await assert.rejects(
      call("salaryNetOverride", { month, id, net: 1, reason: "Locked" }),
      /locked/,
    );
    await call("firm", { id: firm.id, name: "Renamed Firm" });
    assert.equal(
      (await call("payrollReview", { month })).employees[0].firm,
      "Synthetic <Firm>",
    );
    await assert.rejects(
      call("salaryAssign", {
        id,
        effective: month,
        grade: "Test grade",
        rate: 100,
      }),
      /locked/,
    );
    await call("correct", {
      id,
      day: "2024-01-31",
      arrival: "09:00",
      departure: "12:00",
      reason: "Later attendance correction",
    });
    assert.equal(
      (await call("payrollReview", { month })).employees[0].calculation.net,
      3900000,
    );
    const payment = {
      id,
      month,
      paidDate: dateKey(),
      method: "Bank transfer",
      reference: "Synthetic reference",
    };
    assert.equal(await call("payrollRecordPayment", { payment }), "saved");
    assert.equal(
      (await call("payrollReview", { month })).employees[0].payment.reference,
      "Synthetic reference",
    );
    await call("payrollExcel", { month });
    const workbook = new (require("exceljs").Workbook)();
    await workbook.xlsx.readFile(
      path.join(profile, "Payroll-" + month + ".xlsx"),
    );
    const summary = workbook.getWorksheet("Payroll summary");
    assert.equal(summary.getCell("B2").value, "Approved and locked");
    assert.equal(summary.getCell("K5").value, 39000);
    assert.equal(summary.getCell("Q5").value, "Synthetic <Firm>");
    assert.equal(summary.getCell("L5").value, "Paid");
    assert.equal(summary.getCell("K6").value, 39000);
    assert.equal(
      workbook.getWorksheet("Salary breakdown").getCell("H3").value,
      1000,
    );
    const paidReview = await call("payrollReview", { month });
    const approvedSlip = makeSalarySlip(
      month,
      paidReview,
      paidReview.employees[0],
    );
    assert.equal(approvedSlip.status, "Approved salary slip");
    assert.equal(approvedSlip.draftNotice, undefined);
    assert.equal(
      approvedSlip.metadata.find(([label]) => label === "Payment status")[1],
      "Paid",
    );
    assert.equal(
      approvedSlip.metadata.find(([label]) => label === "Payment reference")[1],
      "Synthetic reference",
    );
    assert.deepEqual(approvedSlip.totals, draftSlip.totals);
    await call("payrollSlip", { month, id });
    for (const [, value] of approvedSlip.totals)
      assert.ok(printedHtml.includes(value));
    assert.match(printedHtml, /Approved salary slip/);
    assert.match(printedHtml, /Synthetic reference/);
    assert.equal(printerDestroyed, 2);
    assert.ok(
      fs.statSync(path.join(profile, "Salary-" + id + "-" + month + ".pdf"))
        .size > 10,
    );
    await call("backup");
    await call("payrollClearPayment", {
      month,
      id,
      reason: "Synthetic mistake",
    });
    assert.equal(
      (await call("payrollReview", { month })).employees[0].payment,
      undefined,
    );
    assert.equal(await call("restore"), "restored");
    await assert.rejects(call("payrollReview", { month }), /Sign in again/);
    await call("login", auth);
    const restored = await call("payrollReview", { month });
    assert.equal(restored.approval.approvedBy, "Office admin");
    assert.equal(restored.employees[0].firm, "Synthetic <Firm>");
    assert.equal(
      (await call("review")).firms.find((x) => x.id === firm.id).name,
      "Renamed Firm",
    );
    assert.equal(restored.employees[0].calculation.net, 3900000);
    assert.equal(
      restored.employees[0].payment.reference,
      "Synthetic reference",
    );
    const firmMonth = "2024-02";
    await call("employee", {
      id: "ZED",
      name: "Zed Synthetic",
      department: "General",
      shift: "Standard",
      phone: "",
      joined: "2024-02-29",
      firmId: "main",
    });
    await call("salaryAssign", {
      id: "ZED",
      effective: firmMonth,
      grade: "Test grade",
      rate: null,
    });
    await call("correct", {
      id: "ZED",
      day: "2024-02-29",
      arrival: "09:00",
      departure: "18:00",
      reason: "Training",
    });
    await call("payrollApprove", { month: firmMonth, firmId: firm.id });
    assert.equal(
      (await call("payrollReview", { month: firmMonth, firmId: "main" }))
        .approval,
      undefined,
    );
    await call("payrollApprove", { month: firmMonth, firmId: "main" });
    await call("payrollRecordPayment", {
      payment: {
        id: "ZED",
        month: firmMonth,
        paidDate: dateKey(),
        method: "Cash",
        reference: "Synthetic firm payment",
      },
    });
    await call("payrollPaymentExport", { month: firmMonth, firmId: "main" });
    await call("payrollAccountingExport", { month: firmMonth, firmId: "main" });
    assert.ok(
      fs.existsSync(
        path.join(
          profile,
          "Salary-Payments-" + firmMonth + "-Main-Office.xlsx",
        ),
      ),
    );
    assert.ok(
      fs.existsSync(
        path.join(
          profile,
          "Payroll-Accounting-" + firmMonth + "-Main-Office.xlsx",
        ),
      ),
    );
    await call("backup");
    await call("payrollClearPayment", {
      month: firmMonth,
      id: "ZED",
      reason: "Synthetic correction",
    });
    await call("restore");
    await call("login", auth);
    assert.equal(
      (await call("payrollReview", { month: firmMonth, firmId: "main" }))
        .employees[0].payment.reference,
      "Synthetic firm payment",
    );
    assert.equal(
      (await call("payrollReview", { month: firmMonth, firmId: firm.id }))
        .approval.firmId,
      firm.id,
    );
    const backup = path.join(profile, "Clockdesk-" + dateKey() + ".clock");
    const legacy = new (require("better-sqlite3"))(
      Buffer.from(fs.readFileSync(backup, "utf8"), "base64"),
    );
    legacy.exec(
      "DROP TABLE payroll_payments; DROP TABLE payroll_approvals; PRAGMA user_version=8;",
    );
    fs.writeFileSync(backup, legacy.serialize().toString("base64"));
    legacy.close();
    assert.equal(await call("restore"), "restored");
    await call("login", auth);
    const old = await call("payrollReview", { month });
    assert.equal(old.approval, undefined);
    assert.equal(old.employees[0].calculation.net, 3900000);
    assert.equal(old.employees[0].payment, undefined);
  } finally {
    if (close) close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
