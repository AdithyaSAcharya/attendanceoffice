import { userInfo } from "node:os";
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  safeStorage,
  session,
  shell,
  type IpcMainInvokeEvent,
} from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import {
  mkdirSync,
  existsSync,
  readdirSync,
  renameSync,
  unlinkSync,
  readFileSync,
  writeFileSync,
  statSync,
} from "node:fs";
import Database from "better-sqlite3";
import Excel from "exceljs";
import { Windows, Synthetic, type FingerprintProvider } from "./scanner";
import {
  request,
  assistantRequest,
  dateKey,
  register,
  days,
  codes,
  type MonthScope,
} from "../shared/domain";
import { monthReview, reviewFlags } from "../shared/monthReview";
import { draftReminder, findRecords, summarizeMonth } from "./assistant";
import { open } from "./store";
import { payrollStore } from "./payroll";
import { payrollWorkbook, salarySlipHtml } from "./payrollDocuments";
import {
  approvedPayrollRows,
  payrollPaymentWorkbook,
  payrollAccountingWorkbook,
} from "./payrollFinanceDocuments";
import { approvalForEmployee } from "../shared/payroll";
import { maskPersonal, mergePersonal } from "./personal";
import { personalPatchSchema } from "../shared/personal";
import { virtualIdStore, loadIdPhoto } from "./virtualIds";
import type { VirtualIdStored } from "../shared/virtualId";
const demo = !app.isPackaged || process.platform === "darwin";
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    const {
      manage,
      previewLeave,
      policy,
      clock,
      dashboard,
      log,
      snapshot,
      db,
      run,
      all,
      record,
      get,
      roster,
      firmIdentityAt,
      report,
      payrollAttendance,
    } = open(
      join(
        app.getPath("userData"),
        demo ? "training.sqlite" : "attendance.sqlite",
      ),
    );
    const payroll = payrollStore({
      all,
      run,
      roster,
      firmIdentityAt,
      payrollAttendance,
    });
    const scanner: FingerprintProvider = demo
      ? new Synthetic()
      : new Windows(join(process.resourcesPath, "scanner", "reader.exe"));
    const win = new BrowserWindow({
      width: 1240,
      height: 820,
      minWidth: 960,
      minHeight: 660,
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: demo,
      },
    });
    const url = pathToFileURL(join(__dirname, "../dist/index.html")).href;
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    session.defaultSession.setPermissionRequestHandler((_, __, cb) =>
      cb(false),
    );
    let until = 0,
      retry = 0,
      busy = false;
    let assistant: AbortController | undefined;
    function lockAdmin() {
      until = 0;
      assistant?.abort();
    }
    win.webContents.on("did-start-navigation", lockAdmin);
    let operator = "";
    const account = userInfo().username;
    const method = demo ? "Simulation" : "Reader";
    function removeFinger(id: string, reason: string) {
      if (run("DELETE FROM fingers WHERE id=?", id).changes)
        log(
          id,
          dateKey(),
          reason,
          "Fingerprint removed",
          operator,
          account,
          method,
        );
    }
    const hash = () => all("SELECT hash FROM admin")[0]?.hash;
    function requireAdmin() {
      if (Date.now() >= until) throw Error("Sign in again");
      until = Date.now() + 300000;
    }
    const seal = (b: Buffer) => safeStorage.encryptString(b.toString("base64"));
    const unseal = (b: Buffer) =>
      Buffer.from(safeStorage.decryptString(b), "base64");
    function requireSecureStorage() {
      if (!safeStorage.isEncryptionAvailable())
        throw Error("Secure storage unavailable");
    }
    const virtualIds = virtualIdStore(
      { all, run, roster },
      (value) => {
        requireSecureStorage();
        return seal(value);
      },
      (value) => {
        requireSecureStorage();
        return unseal(value);
      },
    );
    function updateVirtualId(
      id: string,
      patch: Partial<VirtualIdStored>,
      reason: string,
    ) {
      return db.transaction(() => {
        const card = virtualIds.save(id, patch);
        log(
          id,
          dateKey(),
          reason,
          "Virtual ID updated",
          operator,
          account,
          "Manual",
        );
        return card;
      })();
    }
    function personalDetails(id: string) {
      if (!all("SELECT id FROM employees WHERE id=?", id).length)
        throw Error("Employee not found");
      const row = all("SELECT cipher FROM employee_personal WHERE id=?", id)[0];
      if (!row) return {};
      if (!safeStorage.isEncryptionAvailable())
        throw Error("Secure storage unavailable");
      return personalPatchSchema.parse(
        JSON.parse(unseal(row.cipher).toString("utf8")),
      );
    }
    function safeWrite(file: string, bytes: Buffer) {
      const temp = file + "." + randomBytes(6).toString("hex") + ".tmp";
      try {
        writeFileSync(temp, bytes, { flag: "wx", flush: true, mode: 0o600 });
        renameSync(temp, file);
      } finally {
        if (existsSync(temp)) unlinkSync(temp);
      }
    }
    const archive = join(
      app.getPath("userData"),
      demo ? "training-copies" : "daily-copies",
    );
    // Keep the destination outside restored data. Only a native folder picker can set it.
    const destination = join(
      app.getPath("userData"),
      demo ? "training-drive" : "office-drive",
    );
    let externalStatus = "",
      copied = "",
      copiedChanges = -1;
    function externalFolder() {
      return existsSync(destination)
        ? unseal(readFileSync(destination)).toString("utf8")
        : "";
    }
    function mirror(file: string, n: number) {
      try {
        const folder = externalFolder();
        if (!folder) {
          externalStatus = "";
          return;
        }
        const target = join(folder, dateKey() + ".clock");
        if (!statSync(folder).isDirectory()) throw Error();
        if (target !== copied || copiedChanges !== n || !existsSync(target)) {
          safeWrite(target, readFileSync(file));
          copied = target;
          copiedChanges = n;
        }
        externalStatus = folder;
      } catch {
        externalStatus = "Unavailable";
        copiedChanges = -1;
      }
    }
    let saved = "",
      changes = -1;
    function daily() {
      if (!hash()) return "";
      try {
        mkdirSync(archive, { recursive: true });
        const file = join(archive, dateKey() + ".clock");
        const n = all("SELECT total_changes() n")[0].n;
        if (saved !== file || changes !== n || !existsSync(file)) {
          safeWrite(file, seal(db.serialize()));
          saved = file;
          changes = n;
        }
        mirror(file, n);
        const files = readdirSync(archive)
          .filter((f) => /^\d{4}-\d{2}-\d{2}\.clock$/.test(f))
          .sort();
        for (const f of files.slice(0, -7)) unlinkSync(join(archive, f));
        return dateKey();
      } catch {
        return "Failed";
      }
    }
    function updateRoster(sql: string, ...values: unknown[]) {
      db.transaction(() => {
        run(sql, ...values);
        snapshot(true);
        snapshot();
        for (const l of all(
          "SELECT l.day,s.off FROM leaves l JOIN employees e ON e.id=l.id JOIN shifts s ON s.name=e.shift WHERE l.day>=?",
          dateKey(),
        )) {
          if (
            l.off
              .split(",")
              .includes(String(new Date(l.day + "T12:00:00").getDay()))
          )
            throw Error(
              "Cancel conflicting leave on " +
                l.day +
                " before changing weekly days off",
            );
        }
      })();
    }
    function loadMonthReview(scope: MonthScope) {
      const day = scope.month + "-01";
      if (day > dateKey())
        throw Error("Choose the current month or an earlier month");
      return monthReview(report(day, "Monthly", scope), new Date());
    }

    async function assist(input: unknown, signal: AbortSignal) {
      const request = assistantRequest.parse(input);
      switch (request.op) {
        case "findRecords":
          return findRecords(request.question, signal);
        case "summarizeMonth":
          return summarizeMonth(loadMonthReview(request), signal);
        case "draftReminder": {
          const employee = roster().find(
            (person) => person.id === request.id && person.active,
          );
          const [day] = report(request.day, "Daily", { employee: request.id });
          if (
            !employee ||
            !day ||
            !reviewFlags(day, new Date()).includes(request.issue)
          )
            throw Error(
              "This attendance issue is no longer open. Refresh the review.",
            );
          return draftReminder(employee.name, day.date, request.issue, signal);
        }
      }
    }

    async function handle(input: unknown) {
      const r = request.parse(input),
        today = dateKey();
      switch (r.op) {
        case "status":
          return {
            demo,
            setup: !hash(),
            reader: await scanner.status(),
            admin: Date.now() < until,
          };
        case "lock":
          lockAdmin();
          return;
        case "setup":
        case "login": {
          if (Date.now() < retry) throw Error("Wait before trying again");
          const saved = hash();
          if (!!saved !== (r.op === "login"))
            throw Error("Refresh and try again");
          const salt = saved?.split(".")[0] ?? randomBytes(16).toString("hex");
          const digest = scryptSync(r.password, salt, 64, {
            N: 65536,
            maxmem: 128 * 1024 * 1024,
          });
          if (!saved)
            run(
              "INSERT INTO admin VALUES(?)",
              salt + "." + digest.toString("hex"),
            );
          else if (
            !timingSafeEqual(digest, Buffer.from(saved.split(".")[1], "hex"))
          ) {
            retry = Date.now() + 3000;
            throw Error("Incorrect password");
          }
          assistant?.abort();
          operator = r.operator;
          until = Date.now() + 300000;
          return;
        }
        case "scan":
        case "enroll": {
          if (r.op === "enroll") requireAdmin();
          else if (!demo && r.sample) throw Error("Simulation disabled");
          const g = new Map<string, Buffer>();
          let matched = "";
          try {
            for (const row of all("SELECT * FROM fingers"))
              g.set(row.id, unseal(row.cipher));
            if (r.op === "enroll") {
              if (
                g.has(r.id) ||
                !roster().some((x) => x.id === r.id && x.active)
              )
                throw Error("Select an active, unenrolled employee");
              const b = await scanner.enroll(r.id, g);
              try {
                requireAdmin();
                db.transaction(() => {
                  run("INSERT INTO fingers VALUES(?,?)", r.id, seal(b));
                  log(
                    r.id,
                    dateKey(),
                    "Registration completed",
                    "Fingerprint enrolled",
                    operator,
                    account,
                    method,
                  );
                })();
              } finally {
                b.fill(0);
              }
              return;
            }
            const id = await scanner.identify(g, r.sample);
            const employee = roster().find((e) => e.id === id && e.active);
            if (!id || !employee) throw Error("No active match");
            matched = id;
            const time = clock(
              id,
              r.direction,
              new Date(),
              method,
              demo ? "Synthetic ID matched" : "Fingerprint matched",
              employee.name,
              account,
            );
            return employee.name + " · " + r.direction + " · " + time;
          } catch (error) {
            const message =
              error instanceof Error &&
              ((matched &&
                error.constructor === Error &&
                !/[/\\\n]/.test(error.message)) ||
                [
                  "No active match",
                  "Already checked in today",
                  "No earlier open check-in today",
                  "Duplicate finger or unsupported template",
                  "Select an active, unenrolled employee",
                ].includes(error.message))
                ? error.message
                : "Scanner operation failed";
            db.transaction(() => {
              if (r.op === "enroll")
                log(
                  r.id,
                  dateKey(),
                  message,
                  "Enrollment rejected",
                  operator,
                  account,
                  method,
                );
              else
                log(
                  matched,
                  dateKey(),
                  message,
                  (r.direction.startsWith("Lunch")
                    ? r.direction
                    : "Check-" + r.direction.toLowerCase()) + " rejected",
                  matched
                    ? roster().find((x) => x.id === matched)?.name
                    : "Unidentified",
                  account,
                  method,
                );
            })();
            throw error;
          } finally {
            for (const b of g.values()) b.fill(0);
          }
        }
      }
      requireAdmin();
      switch (r.op) {
        case "virtualIds":
          return virtualIds.list(r.id);
        case "virtualIdSave":
          return updateVirtualId(r.id, r.fields, "ID card details updated");
        case "virtualIdPhoto": {
          virtualIds.list(r.id);
          const selected = await dialog.showOpenDialog(win, {
            title: "Choose employee photo",
            properties: ["openFile"],
            filters: [
              { name: "Employee photo", extensions: ["jpg", "jpeg", "png"] },
            ],
          });
          if (selected.canceled || !selected.filePaths[0]) return null;
          requireAdmin();
          return updateVirtualId(
            r.id,
            { photo: loadIdPhoto(selected.filePaths[0]) },
            "ID card photo updated",
          );
        }
        case "virtualIdRemovePhoto":
          return updateVirtualId(
            r.id,
            { photo: undefined },
            "ID card photo removed",
          );
        case "personalSummary":
          return maskPersonal(personalDetails(r.id));
        case "personalSave": {
          if (!safeStorage.isEncryptionAvailable())
            throw Error("Secure storage unavailable");
          const next = mergePersonal(personalDetails(r.id), r.patch);
          db.transaction(() => {
            run(
              "INSERT INTO employee_personal VALUES(?,?) ON CONFLICT(id) DO UPDATE SET cipher=excluded.cipher",
              r.id,
              seal(Buffer.from(JSON.stringify(next))),
            );
            log(
              r.id,
              today,
              "Personal details updated",
              "Personal details",
              operator,
              account,
              "Manual",
            );
          })();
          return maskPersonal(next);
        }
        case "payrollReview":
          return payroll.review(r.month, r.firmId);
        case "payrollApprove": {
          const ready = payroll.readyForApproval(r.month, r.firmId);
          const net = ready.employees.reduce(
            (sum, employee) => sum + (employee.calculation?.net ?? 0),
            0,
          );
          const confirmation = await dialog.showMessageBox(win, {
            type: "question",
            message:
              "Approve and lock payroll for " +
              (ready.scope ? ready.scope.name + " · " : "") +
              r.month +
              "?",
            detail:
              ready.employees.length +
              " employee salaries · Net " +
              new Intl.NumberFormat("en-IN", {
                style: "currency",
                currency: "INR",
              }).format(net / 100) +
              ". Subsequent attendance and salary edits will not change this approved payroll.",
            buttons: ["Cancel", "Approve and lock"],
            defaultId: 0,
            cancelId: 0,
          });
          if (confirmation.response !== 1) return;
          requireAdmin();
          db.transaction(() => {
            payroll.approve(r.month, operator, r.firmId);
            log(
              "",
              r.month + "-01",
              "Approved and locked payroll for " +
                (ready.scope ? ready.scope.name + " · " : "") +
                r.month,
              "Payroll approved",
              operator,
              account,
              "Manual",
            );
          })();
          return "approved";
        }
        case "payrollRecordPayment":
          db.transaction(() => {
            payroll.recordPayment(r.payment, operator);
            log(
              r.payment.id,
              r.payment.month + "-01",
              "Recorded salary payment",
              "Payroll payment recorded",
              operator,
              account,
              "Manual",
            );
          })();
          return "saved";
        case "payrollClearPayment":
          db.transaction(() => {
            payroll.clearPayment(r.month, r.id);
            log(
              r.id,
              r.month + "-01",
              r.reason,
              "Payroll payment reversed",
              operator,
              account,
              "Manual",
            );
          })();
          return "saved";
        case "payrollExcel":
        case "payrollPaymentExport":
        case "payrollAccountingExport": {
          const report = payroll.review(r.month, r.firmId);
          const finance = r.op !== "payrollExcel";
          if (finance) approvedPayrollRows(report);
          const suffix = report.scope
            ? "-" +
              (report.scope.name
                .replace(/[^A-Za-z0-9_-]+/g, "-")
                .replace(/^-+|-+$/g, "") || report.scope.id)
            : "";
          const prefix =
            r.op === "payrollPaymentExport"
              ? "Salary-Payments"
              : r.op === "payrollAccountingExport"
                ? "Payroll-Accounting"
                : "Payroll";
          const draftSuffix =
            finance ||
            report.approval ||
            report.employees.some((employee) => employee.approval)
              ? ""
              : "-Draft";
          const { filePath } = await dialog.showSaveDialog(win, {
            title:
              r.op === "payrollPaymentExport"
                ? "Export payment register and bank transfer queue (includes bank details)"
                : r.op === "payrollAccountingExport"
                  ? "Export payroll accounting report"
                  : "Export monthly payroll",
            defaultPath:
              prefix + "-" + r.month + suffix + draftSuffix + ".xlsx",
            filters: [{ name: "Excel workbook", extensions: ["xlsx"] }],
          });
          if (!filePath) return;
          requireAdmin();
          const workbook =
            r.op === "payrollPaymentExport"
              ? payrollPaymentWorkbook(r.month, report, personalDetails)
              : r.op === "payrollAccountingExport"
                ? payrollAccountingWorkbook(r.month, report)
                : payrollWorkbook(r.month, report);
          const bytes = await workbook.xlsx.writeBuffer();
          requireAdmin();
          safeWrite(filePath, Buffer.from(bytes));
          if (finance)
            log(
              "",
              r.month + "-01",
              "Exported " +
                prefix +
                " · " +
                (report.scope?.name || "All approved firms"),
              "Payroll financial export",
              operator,
              account,
              "Manual",
            );
          return "saved";
        }
        case "payrollSlip": {
          const report = payroll.review(r.month);
          const employee = report.employees.find((item) => item.id === r.id);
          if (!employee?.calculation)
            throw Error(
              "Assign a salary grade before generating a salary slip",
            );
          const { filePath } = await dialog.showSaveDialog(win, {
            title: "Save salary slip",
            defaultPath:
              "Salary-" +
              r.id +
              "-" +
              r.month +
              (approvalForEmployee(report, employee) ? "" : "-Draft") +
              ".pdf",
            filters: [{ name: "PDF document", extensions: ["pdf"] }],
          });
          if (!filePath) return;
          requireAdmin();
          const printer = new BrowserWindow({
            show: false,
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          });
          try {
            await printer.loadURL(
              "data:text/html;charset=utf-8," +
                encodeURIComponent(salarySlipHtml(r.month, report, employee)),
            );
            const bytes = await printer.webContents.printToPDF({
              pageSize: "A4",
              printBackground: true,
            });
            requireAdmin();
            safeWrite(filePath, bytes);
          } finally {
            printer.destroy();
          }
          return "saved";
        }
        case "salaryPlan":
          db.transaction(() => {
            payroll.savePlan(r.plan);
            log(
              "",
              today,
              "Salary grade " + r.plan.grade + " effective " + r.plan.effective,
              "Salary grade saved",
              operator,
              account,
              "Manual",
            );
          })();
          break;
        case "salaryAssign":
          db.transaction(() => {
            payroll.assign(r);
            log(
              r.id,
              today,
              "Salary assignment effective " + r.effective,
              "Salary assigned",
              operator,
              account,
              "Manual",
            );
          })();
          break;
        case "salaryNetOverride":
          db.transaction(() => {
            payroll.setNetOverride(r);
            log(
              r.id,
              today,
              (r.net === null
                ? "Cleared final net override: "
                : "Final net set to INR " +
                  (r.net / 100).toFixed(2) +
                  (r.waiveAttendanceDeductions === true
                    ? "; attendance deductions waived"
                    : r.waiveAttendanceDeductions === false
                      ? "; attendance deductions applied"
                      : "") +
                  ": ") + r.reason,
              "Final pay override · " + r.month,
              operator,
              account,
              "Manual",
            );
          })();
          break;
        case "salaryAdjust":
          db.transaction(() => {
            payroll.adjust(r);
            log(
              r.id,
              today,
              "Salary adjustment for " + r.month,
              "Salary adjusted",
              operator,
              account,
              "Manual",
            );
          })();
          break;
        case "leavePreview":
          return previewLeave(r);
        case "allowance":
        case "rules":
        case "leave":
        case "cancelLeave":
        case "lunch":
          manage(r, operator, account);
          break;
        case "manual": {
          const now = new Date(),
            time = now.toTimeString().slice(0, 5);
          if (!roster().some((e) => e.id === r.id && e.active))
            throw Error("Employee is inactive");
          return clock(
            r.id,
            r.direction,
            now,
            "Manual",
            r.reason,
            operator,
            account,
            r.expectedDay,
          );
        }
        case "password": {
          if (Date.now() < retry) throw Error("Wait before trying again");
          const [old, digest] = hash().split(".");
          const derive = (pw: string, salt: string) =>
            scryptSync(pw, salt, 64, { N: 65536, maxmem: 128 * 1024 * 1024 });
          if (
            !timingSafeEqual(derive(r.current, old), Buffer.from(digest, "hex"))
          ) {
            retry = Date.now() + 3000;
            throw Error("Incorrect current password");
          }
          const salt = randomBytes(16).toString("hex");
          run(
            "UPDATE admin SET hash=?",
            salt + "." + derive(r.password, salt).toString("hex"),
          );
          lockAdmin();
          return "changed";
        }
        case "deleteDepartment":
          if (
            r.name === "General" ||
            all("SELECT id FROM employees WHERE department=?", r.name).length
          )
            throw Error("Keep General and assigned departments");
          run("DELETE FROM departments WHERE name=?", r.name);
          break;
        case "deleteShift":
          if (
            r.name === "Standard" ||
            all("SELECT id FROM employees WHERE shift=?", r.name).length
          )
            throw Error("Keep Standard and assigned shifts");
          run("DELETE FROM shifts WHERE name=?", r.name);
          break;
        case "review":
          return {
            policy: policy(today),
            leaves: all("SELECT * FROM leaves ORDER BY day DESC"),
            allowances: all("SELECT * FROM allowances"),
            people: roster(),
            backup: daily(),
            externalStatus,
            ...dashboard(),
            firms: all("SELECT * FROM firms ORDER BY name"),
            departments: all("SELECT * FROM departments"),
            shifts: all("SELECT * FROM shifts"),
            holidays: all("SELECT * FROM holidays ORDER BY day"),
            operator,
            audit: all(
              "SELECT * FROM audit LEFT JOIN event_info USING(seq) ORDER BY seq DESC",
            ),
          };
        case "employee":
          if (r.joined && r.joined > today)
            throw Error("Start date must be today or earlier");
          if (
            !!r.editing !==
            !!all("SELECT id FROM employees WHERE id=? COLLATE NOCASE", r.id)
              .length
          )
            throw Error("Check the employee ID or use Edit");
          db.transaction(() => {
            const previousFirm = roster().find(
              (employee) => employee.id === r.id,
            )?.firmId;
            const firmId = r.firmId ?? previousFirm ?? "main";
            if (!all("SELECT id FROM firms WHERE id=?", firmId).length)
              throw Error("Choose an existing firm");
            updateRoster(
              "INSERT INTO employees VALUES(?,?,?,?,?,1,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,phone=excluded.phone,department=excluded.department,shift=excluded.shift",
              r.id,
              r.name,
              r.phone,
              r.department,
              r.shift,
              r.joined ?? today,
            );
            if (!r.editing || previousFirm !== firmId) {
              run(
                "INSERT INTO firm_assignments VALUES(?,?,?) ON CONFLICT(id,effective) DO UPDATE SET firmId=excluded.firmId",
                r.id,
                r.editing ? today : (r.joined ?? today),
                firmId,
              );
              if (r.editing || r.firmId)
                log(
                  r.id,
                  today,
                  "Firm assigned: " +
                    all("SELECT name FROM firms WHERE id=?", firmId)[0].name,
                  "Firm assigned",
                  operator,
                  account,
                  "Manual",
                );
            }
          })();
          break;
        case "archive":
        case "activate":
          db.transaction(() => {
            run(
              "UPDATE employees SET active=? WHERE id=?",
              Number(r.op === "activate"),
              r.id,
            );
            snapshot();
            if (
              r.op === "archive" &&
              all("SELECT 1 FROM leaves WHERE id=? AND day>=?", r.id, today)
                .length
            )
              throw Error("Cancel current and upcoming leave before archiving");
            if (r.op === "archive") removeFinger(r.id, "Employee archived");
          })();
          break;
        case "remove":
          db.transaction(() =>
            removeFinger(r.id, "Removed by administrator"),
          )();
          break;
        case "firm":
          db.transaction(() => {
            const firmId = r.id ?? randomBytes(8).toString("hex");
            if (r.id && !all("SELECT id FROM firms WHERE id=?", r.id).length)
              throw Error("Firm not found");
            if (
              all(
                "SELECT id FROM firms WHERE name=? COLLATE NOCASE AND id<>?",
                r.name,
                firmId,
              ).length
            )
              throw Error("This firm already exists");
            run(
              "INSERT INTO firms VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name",
              firmId,
              r.name,
            );
            log(
              "",
              today,
              r.name,
              r.id ? "Firm renamed" : "Firm created",
              operator,
              account,
              "Manual",
            );
          })();
          break;
        case "deleteFirm":
          db.transaction(() => {
            if (
              r.id === "main" ||
              all("SELECT id FROM firm_assignments WHERE firmId=?", r.id).length
            )
              throw Error(
                "Keep the default firm and firms with employee history",
              );
            const firm = all("SELECT name FROM firms WHERE id=?", r.id)[0];
            if (!firm) throw Error("Firm not found");
            run("DELETE FROM firms WHERE id=?", r.id);
            log(
              "",
              today,
              firm.name,
              "Firm removed",
              operator,
              account,
              "Manual",
            );
          })();
          break;
        case "department":
          run("INSERT OR IGNORE INTO departments VALUES(?)", r.name);
          break;
        case "shift":
          if (r.start === r.end) throw Error("Start and end must differ");
          updateRoster(
            "INSERT OR REPLACE INTO shifts VALUES(?,?,?,?)",
            r.name,
            r.start,
            r.end,
            r.off,
          );
          break;
        case "holiday":
          if (r.name && all("SELECT 1 FROM leaves WHERE day=?", r.day).length)
            throw Error("Cancel leave on this date before declaring a holiday");
          if (r.name)
            run("INSERT OR REPLACE INTO holidays VALUES(?,?)", r.day, r.name);
          else run("DELETE FROM holidays WHERE day=?", r.day);
          break;
        case "correct":
          record(
            r.id,
            r.day,
            r.arrival,
            r.departure || null,
            "Manual",
            r.reason,
            "Correction",
            operator,
            account,
            r.inDate,
            r.outDate,
          );
          break;
        case "copyDraft":
          clipboard.writeText(r.text);
          break;
        case "message": {
          const phone = all("SELECT phone FROM employees WHERE id=?", r.id)[0]
            ?.phone;
          if (!/^\d{8,15}$/.test(phone))
            throw Error("Add country code and phone number");
          await shell.openExternal(
            "https://wa.me/" + phone + "?text=" + encodeURIComponent(r.message),
          );
          break;
        }
        case "report":
          return report(r.day, r.period, r);
        case "monthReview":
          return loadMonthReview(r);
        case "csv":
        case "xlsx": {
          const rows = report(r.day, r.period, r).map((x) => ({
            ...x,
            breaks: x.breaks
              .map((b: any) => b.started + " to " + (b.finished || "Open"))
              .join("; "),
            returnDue: x.returnDue
              ? new Date(x.returnDue).toLocaleString("en-GB")
              : "",
          }));
          if (!rows.length) throw Error("No rows in period");
          const book = new Excel.Workbook(),
            sheet = book.addWorksheet("Attendance");
          sheet.columns = Object.keys(rows[0]).map((key) => ({
            header: key,
            key,
            width: 20,
          }));
          for (const row of rows)
            sheet.addRow(
              Object.values(row).map((v) =>
                typeof v === "string" && /^[=+@\-\t\r]/.test(v) ? "'" + v : v,
              ),
            );
          sheet.views = [{ state: "frozen", ySplit: 1 }];
          sheet.autoFilter = {
            from: "A1",
            to: sheet.getCell(1, sheet.columnCount).address,
          };
          if (r.op === "xlsx") {
            if (r.period === "Monthly") {
              const grid = book.addWorksheet("Monthly register");
              grid.addRow([
                "ID",
                "Employee",
                ...days(r.day, "Monthly").map((d) => d.slice(-2)),
              ]);
              for (const row of register(rows, r.day)) grid.addRow(row);
              grid.getColumn(1).width = 15;
              grid.getColumn(2).width = 28;
              grid.views = [{ state: "frozen", xSplit: 2, ySplit: 1 }];
              grid.getRow(1).font = { bold: true };
              grid.addRow([]);
              for (const pair of Object.entries(codes)) grid.addRow(pair);
            }
            const summary = book.addWorksheet("Employee totals");
            summary.addRow([
              "ID",
              "Employee",
              "Days attended",
              "Absent",
              "Open entries",
              "Half days",
              "Leave",
              "Short days",
              "Breaks (min)",
              "Excess (min)",
              "Break count",
              "Worked (min)",
              "Late (min)",
              "Early (min)",
              "Overtime (min)",
              "Undertime (min)",
            ]);
            for (const id of new Set(rows.map((x) => x.id))) {
              const group = rows.filter((x) => x.id === id);
              const name = String(group.at(-1)!.name);
              summary.addRow([
                /^[=+@-]/.test(id) ? "'" + id : id,
                /^[=+@-]/.test(name) ? "'" + name : name,
                group.filter((x) => x.arrival).length,
                group.filter((x) => x.status === "Absent").length,
                group.filter((x) => x.code === "O").length,
                ...["HD", "L", "S"].map(
                  (c) => group.filter((x) => x.code === c).length,
                ),
                group.reduce((sum, x) => sum + x.breakMinutes, 0),
                group.reduce((sum, x) => sum + x.excessMinutes, 0),
                group.reduce((sum, x) => sum + x.breakCount, 0),
                ...(
                  ["worked", "late", "early", "overtime", "undertime"] as const
                ).map((k) => group.reduce((v, x) => v + x[k], 0)),
              ]);
            }
            summary.columns.forEach((c) => (c.width = 21));
            summary.getRow(1).font = { bold: true };
            summary.views = [{ state: "frozen", ySplit: 1 }];
          }
          sheet.getRow(1).height = 24;
          sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
          sheet.getRow(1).eachCell(
            (cell) =>
              (cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FF115E59" },
              }),
          );

          const { filePath } = await dialog.showSaveDialog(win, {
            defaultPath: "Attendance-" + r.day + "." + r.op,
          });
          if (filePath) {
            requireAdmin();
            if (!filePath.endsWith("." + r.op))
              throw Error("Use the selected export extension");
            safeWrite(filePath, Buffer.from(await book[r.op].writeBuffer()));
            return "saved";
          }
          break;
        }
        case "external": {
          const result = await dialog.showOpenDialog(win, {
            title: "Choose a backup folder on the external drive",
            properties: ["openDirectory", "createDirectory"],
          });
          const root = result.filePaths[0];
          if (!root) return;
          requireAdmin();
          const folder = join(
            root,
            (demo ? "Clockdesk-Training-" : "Clockdesk-") +
              randomBytes(6).toString("hex"),
          );
          try {
            mkdirSync(folder, { mode: 0o700 });
            safeWrite(join(folder, today + ".clock"), seal(db.serialize()));
            safeWrite(destination, seal(Buffer.from(folder)));
          } catch {
            throw Error(
              "Could not save the backup. Choose a writable folder with enough space.",
            );
          }
          copiedChanges = -1;
          daily();
          return "connected";
        }
        case "disconnect":
          if (existsSync(destination)) unlinkSync(destination);
          externalStatus = "";
          break;
        case "backup": {
          const { filePath } = await dialog.showSaveDialog(win, {
            defaultPath: "Clockdesk-" + today + ".clock",
          });
          if (filePath) {
            requireAdmin();
            if (!filePath.endsWith(".clock"))
              throw Error("Use .clock extension");
            safeWrite(filePath, seal(db.serialize()));
            return "saved";
          }
          break;
        }
        case "restore": {
          const path = (
            await dialog.showOpenDialog(win, {
              defaultPath: archive,
              filters: [{ name: "Clockdesk", extensions: ["clock"] }],
            })
          ).filePaths[0];
          if (!path) return;
          if (statSync(path).size > 256 * 1024 ** 2)
            throw Error("Backup too large");
          const copy = new Database(unseal(readFileSync(path)), {
            readonly: true,
          });
          try {
            if (
              copy.pragma("integrity_check", { simple: true }) !== "ok" ||
              ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(
                Number(copy.pragma("user_version", { simple: true })),
              ) ||
              (copy.pragma("foreign_key_check") as unknown[]).length > 0 ||
              copy.pragma("application_id", { simple: true }) !==
                (demo ? 101 : 102)
            )
              throw Error("Incompatible backup");
            if (
              (
                await dialog.showMessageBox(win, {
                  message:
                    "Replace all records and administrator password with this backup?",
                  buttons: ["Cancel", "Restore"],
                  defaultId: 0,
                  cancelId: 0,
                })
              ).response !== 1
            )
              return;
            requireAdmin();
            writeFileSync(
              join(app.getPath("userData"), "before-" + Date.now() + ".clock"),
              seal(db.serialize()),
            );
            const tables = [
              "admin",
              "departments",
              "shifts",
              "employees",
              "holidays",
              "fingers",
              "attendance",
              "audit",
              "assignments",
              "event_info",
              "holiday_work",
              "break_rules",
              "breaks",
              "lunches",
              "leaves",
              "allowances",
              "rules",
              "employee_personal",
              "salary_plans",
              "salary_assignments",
              "salary_adjustments",
              "employee_virtual_ids",
              "payroll_approvals",
              "payroll_payments",
              "firms",
              "firm_assignments",
              "salary_net_overrides",
              "salary_deduction_waivers",
              "firm_payroll_approvals",
              "firm_payroll_payments",
            ];
            db.transaction(() => {
              for (const t of [...tables].reverse()) run("DELETE FROM " + t);
              for (const t of tables) {
                if (
                  ["firm_payroll_approvals", "firm_payroll_payments"].includes(
                    t,
                  ) &&
                  Number(copy.pragma("user_version", { simple: true })) < 12
                )
                  continue;
                if (
                  t === "salary_deduction_waivers" &&
                  Number(copy.pragma("user_version", { simple: true })) < 11
                )
                  continue;
                if (
                  [
                    "firms",
                    "firm_assignments",
                    "salary_net_overrides",
                  ].includes(t) &&
                  Number(copy.pragma("user_version", { simple: true })) < 10
                )
                  continue;
                if (
                  ["payroll_approvals", "payroll_payments"].includes(t) &&
                  Number(copy.pragma("user_version", { simple: true })) < 9
                )
                  continue;
                if (
                  t === "employee_virtual_ids" &&
                  Number(copy.pragma("user_version", { simple: true })) < 8
                )
                  continue;
                if (
                  [
                    "employee_personal",
                    "salary_plans",
                    "salary_assignments",
                    "salary_adjustments",
                  ].includes(t) &&
                  Number(copy.pragma("user_version", { simple: true })) < 7
                )
                  continue;
                if (
                  ["breaks", "break_rules"].includes(t) &&
                  Number(copy.pragma("user_version", { simple: true })) < 6
                )
                  continue;
                if (
                  ["lunches", "leaves", "allowances", "rules"].includes(t) &&
                  Number(copy.pragma("user_version", { simple: true })) < 5
                )
                  continue;
                if (
                  ["event_info", "holiday_work"].includes(t) &&
                  Number(copy.pragma("user_version", { simple: true })) < 3
                )
                  continue;
                if (
                  t === "assignments" &&
                  copy.pragma("user_version", { simple: true }) === 1
                )
                  continue;
                for (const row of copy
                  .prepare("SELECT * FROM " + t)
                  .raw()
                  .iterate() as Iterable<any[]>)
                  run(
                    "INSERT INTO " +
                      t +
                      (t === "attendance" && row.length === 8
                        ? "(id,day,arrival,departure,start,end,rest,source)"
                        : "") +
                      " VALUES(" +
                      row.map(() => "?").join(",") +
                      ")",
                    ...row,
                  );
              }
              db.exec(
                "INSERT INTO breaks(day,id,started,finished) SELECT day,id,started,finished FROM lunches; DELETE FROM lunches;",
              );
              snapshot(true);
              if (
                !hash() ||
                all("SELECT hash FROM admin").length !== 1 ||
                !/^[a-f0-9]{32}\.[a-f0-9]{128}$/.test(hash())
              )
                throw Error("Invalid account");
            })();
            lockAdmin();
            return "restored";
          } finally {
            copy.close();
          }
        }
      }
    }
    db.pragma("application_id=" + (demo ? 101 : 102));
    daily();
    const timer = setInterval(daily, 60000);
    timer.unref();
    function authorizedSender(event: IpcMainInvokeEvent) {
      return (
        event.sender === win.webContents &&
        event.senderFrame === win.webContents.mainFrame &&
        event.senderFrame?.url === url
      );
    }
    function safeError(error: unknown) {
      return {
        error:
          error instanceof Error &&
          error.constructor === Error &&
          !/[\/\\]|\n/.test(error.message)
            ? error.message
            : "Operation failed. Check input, storage and device.",
      };
    }
    ipcMain.handle("clock", async (event, input) => {
      if (!authorizedSender(event) || busy)
        return { error: "Station busy or access denied" };
      busy = true;
      try {
        return { value: await handle(input) };
      } catch (error) {
        return safeError(error);
      } finally {
        busy = false;
      }
    });
    ipcMain.handle("clock:assist", async (event, input) => {
      if (!authorizedSender(event)) return { error: "Access denied" };
      if (assistant)
        return { error: "The local assistant is busy. Try again shortly." };
      try {
        requireAdmin();
        assistant = new AbortController();
        const { signal } = assistant;
        const value = await assist(input, signal);
        if (signal.aborted || Date.now() >= until) throw Error("Sign in again");
        return { value };
      } catch (error) {
        return safeError(error);
      } finally {
        assistant = undefined;
      }
    });
    win.on("closed", () => {
      lockAdmin();
      clearInterval(timer);
      daily();
      db.close();
      app.quit();
    });
    win.loadURL(url);
  });
