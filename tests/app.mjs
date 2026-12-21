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
      assert.equal(db.pragma("user_version", { simple: true }), 8);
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
        .replace("user_version=8", "user_version=3"),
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
      [488, 40, 12, "P"],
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
      ["03", "05:12", "P"],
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
    unpaidLeaveDays: 1,
    paidLeaveDays: 2,
    incompleteDays: 1,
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
