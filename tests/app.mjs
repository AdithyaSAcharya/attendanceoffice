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
const { days, totals, dateKey, punch, request } = bundle(
  "src/shared/domain.ts",
);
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
  let handler, win, close;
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
      handle(_, fn) {
        handler = fn;
      },
    },
    safeStorage: {
      encryptString: (s) => Buffer.from(s),
      decryptString: (b) => b.toString(),
    },
    dialog: {
      showSaveDialog: (_, opt) => ({
        filePath: path.join(dir, opt.defaultPath),
      }),
      showOpenDialog: () => ({
        filePaths: [path.join(dir, "Clockdesk-" + dateKey() + ".clock")],
      }),
      showMessageBox: () => ({ response: 1 }),
    },
  };
  const start = async () => {
    bundle("src/main/main.ts", { electron });
    await Promise.resolve();
  };
  await start();
  const call = async (op, data = {}) => {
    const res = await handler(
      { sender: win.webContents, senderFrame: win.webContents.mainFrame },
      { op, ...data },
    );
    if (res.error) throw Error(res.error);
    return res.value;
  };
  try {
    await assert.rejects(call("review"));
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
    await call("login", auth);
    assert.equal(
      (await call("review")).people.find((x) => x.id === id).enrolled,
      1,
    );
    const copy = path.join(dir, "Clockdesk-" + dateKey() + ".clock");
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
      "INSERT INTO employees VALUES('T','Demo','','General','Standard',1,'2024-01-01');INSERT INTO attendance VALUES('T','2024-01-02','09:12','17:59','09:00','18:00',0,'Manual');INSERT INTO audit(seq,id) VALUES(1,'T')",
    );
    old.close();
    for (let i = 0; i < 2; i++) {
      const { db, report, all } = open(file);
      assert.equal(report("2024-01-02", "Daily")[0].late, 12);
      assert.equal(all("SELECT * FROM audit").length, 1);
      assert.equal(db.pragma("user_version", { simple: true }), 3);
      db.close();
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
