const path = require("path"),
  fs = require("fs"),
  { chromium } = require("playwright-core");
const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "office-"));
let win, close, copied;
const handlers = new Map();
const electron = {
  app: {
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    getPath: () => dir,
    quit() {},
  },
  BrowserWindow: class {
    constructor(options) {
      this.hidden = options.show === false;
      if (!this.hidden) win = this;
    }
    webContents = {
      on() {},
      setWindowOpenHandler() {},
      mainFrame: {},
      printToPDF: async () => Buffer.from("%PDF-1.4 test fixture"),
    };
    on(_, fn) {
      if (!this.hidden) close = fn;
    }
    loadURL(url) {
      this.webContents.mainFrame.url = url;
    }
    destroy() {}
  },
  session: { defaultSession: { setPermissionRequestHandler() {} } },
  ipcMain: {
    handle(channel, fn) {
      handlers.set(channel, fn);
    },
  },
  clipboard: {
    writeText: (text) => {
      copied = text;
    },
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s),
    decryptString: (b) => b.toString(),
  },
  dialog: {
    showSaveDialog: (_, opt) => ({ filePath: path.join(dir, opt.defaultPath) }),
    showMessageBox: () => ({ response: 1 }),
  },
};
new Function("require", "__dirname", fs.readFileSync("out/main.cjs", "utf8"))(
  (k) => (k === "electron" ? electron : require(k)),
  path.resolve("out"),
);
const rpc = (r, channel = "clock") =>
  handlers.get(channel)(
    { sender: win.webContents, senderFrame: win.webContents.mainFrame },
    r,
  );
async function call(op, x = {}) {
  let r = await rpc({ op, ...x });
  if (r.error) throw Error(r.error);
  return r.value;
}
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ["--allow-file-access-from-files"],
  });
  try {
    const t = await b.newPage({ viewport: { width: 1290, height: 830 } });
    t.on("pageerror", console.error);
    t.on("dialog", (d) => d.accept());
    t.setDefaultTimeout(15000);
    await t.exposeFunction("desktop", rpc);
    await t.addInitScript(
      "window.clock={invoke:r=>window.desktop(r),assist:r=>window.desktop(r,'clock:assist')}",
    );
    const password = "test-office-only";
    await call("setup", { password, operator: "Test admin" });
    const day = new Date().toLocaleDateString("sv-SE");
    await call("holiday", { day, name: "Office holiday" });
    for (let name of ["Finance", "Operations", "Sales"])
      await call("department", { name });
    for (let i = 0; i < 30; i++) {
      const id = "T" + (101 + i),
        name =
          [
            "Asha Rao",
            "Dev Kumar",
            "Ira Shah",
            "Jay Roy",
            "Kiran Sen",
            "Lila Das",
            "Maya Rai",
            "Neha Bhat",
          ][i] || "Test employee " + i;
      await call("employee", {
        name,
        id,
        department: ["Finance", "Operations", "Sales"][i % 3],
        phone: "",
        shift: "Standard",
        joined: day.slice(0, 4) + "-01-01",
      });
      if (i !== 2 && i < 24)
        await call("correct", {
          id,
          day,
          arrival: i % 6 === 1 ? "09:12" : "08:55",
          departure: i % 5 === 0 ? "18:05" : "",
          reason: "Training fixture",
        });
    }
    for (let n = 1; n < Number(day.slice(-2)); n++) {
      const date = day.slice(0, 8) + String(n).padStart(2, "0");
      if (new Date(date + "T12:00:00").getDay() === 0) continue;
      for (const i of [2, 5, 8, 11, 14, 17, 20, 23])
        if ((n + i) % 8 !== 0)
          await call("correct", {
            day: date,
            id: "T" + (101 + i),
            arrival: "09:00",
            departure: (n + i) % 7 === 0 ? "13:30" : "18:00",
            reason: "Training fixture",
          });
    }
    await call("shift", {
      name: "Standard",
      start: "09:00",
      end: "18:00",
      off: "",
    });
    await call("enroll", { id: "T125" });
    await call("lock");
    await call("scan", { sample: "T125", direction: "In" });
    await t.goto(win.webContents.mainFrame.url);
    const click = async (name) => {
      await t.getByRole("button", { name, exact: true }).first().click();
      await t.waitForTimeout(200);
    };
    const snap = async (name) => {
      await t.mouse.move(3, 3);
      await t.waitForTimeout(250);
      await t.screenshot({ path: name + ".png" });
      console.log(name);
    };
    await click("Admin");
    await t.fill("[name=operator]", "Test admin");
    await t.fill("[name=password]", password);
    await click("Show Password");
    if ((await t.locator("[name=password]").getAttribute("type")) !== "text")
      throw Error("Password reveal failed");
    await click("Hide Password");
    if (
      (await t.locator("[name=password]").getAttribute("type")) !== "password"
    )
      throw Error("Password hide failed");
    await click("Sign in");
    await t.locator("tbody tr").first().waitFor();
    if (
      !(await t
        .locator("html")
        .evaluate((html) => html.classList.contains("dark")))
    )
      throw Error("Clockdesk must start in the dark theme for a fresh profile");
    const guide = t.getByRole("region", { name: "What you can do" });
    await guide.locator("summary").click();
    await guide
      .getByText("See arrivals, departures and late employees")
      .waitFor();
    await guide.locator("summary").click();
    await snap("Holiday");
    await t.getByRole("combobox").selectOption("Holiday");
    if ((await t.locator("tbody tr").count()) !== 24)
      throw Error("Holiday filter");
    await t.getByRole("combobox").selectOption("All");
    await click("Check in");
    await t.fill("[name=reason]", "Approved office duty");
    await snap("Manual-reason");
    await click("Confirm check-in");
    await t.locator("[data-detail-page]").waitFor({ state: "hidden" });
    if (!(await call("review")).today.find((x) => x.id === "T103").arrival)
      throw Error("manual failed");
    await t
      .locator("tbody tr")
      .filter({ hasText: "T103" })
      .getByRole("button", { name: "Lunch out", exact: true })
      .click();
    await t.fill("[name=reason]", "Lunch test");
    await click("Confirm lunch out");
    await t
      .getByRole("button", { name: "Lunch in", exact: true })
      .first()
      .waitFor();
    const row = t.locator("tbody tr").filter({ hasText: "T103" });
    for (const label of ["Lunch in", "Lunch out", "Lunch in"]) {
      await row.getByRole("button", { name: label, exact: true }).click();
      await t.fill("[name=reason]", "Testing repeated breaks");
      await click("Confirm " + label.toLowerCase());
      await t.locator("[data-detail-page]").waitFor({ state: "hidden" });
    }
    await row.getByText("2 breaks", { exact: false }).waitFor();
    await row.getByRole("button", { name: "Breaks", exact: true }).click();
    if ((await t.locator("[data-detail-page] select option").count()) !== 3)
      throw Error("Missing break choices");
    await snap("Break-editor");
    await click("Cancel");
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const prior = yesterday.toLocaleDateString("sv-SE");
    if (prior.slice(0, 4) === day.slice(0, 4) && !prior.endsWith("01-01")) {
      await call("correct", {
        id: "T102",
        day: prior,
        arrival: "09:00",
        departure: "",
        reason: "Missed return",
      });
      await call("lunch", {
        id: "T102",
        day: prior,
        started: prior + "T12:00",
        finished: "",
        reason: "Test warning",
      });
      await click("Refresh");
      await t.getByText("Missing lunch returns", { exact: false }).waitFor();
      await snap("Warning");
      await click("Review break");
      await t.fill("[name=finished]", prior + "T13:15");
      await t.fill("[name=reason]", "Test corrected return");
      await click("Save changes");
      await t.locator("[data-detail-page]").waitFor({ state: "hidden" });
      if ((await call("review")).openBreaks.length)
        throw Error("Unresolved break");
    }
    await click("Employees");
    await click("View details for Asha Rao (T101)");
    await t.getByRole("heading", { name: "Employee details" }).waitFor();
    await snap("Employee-profile");
    await click("Firms");
    await click("Add firm");
    await t.getByLabel("Firm name").fill("Synthetic Firm");
    await click("Add firm");
    await t.getByText("Synthetic Firm", { exact: true }).waitFor();
    await t.getByRole("button", { name: "Edit firm Synthetic Firm" }).click();
    await t.getByLabel("Firm name").fill("Example Consulting");
    await click("Save changes");
    await t.getByText("Example Consulting", { exact: true }).waitFor();
    await snap("Firms");
    await click("Employees");
    await click("View details for Asha Rao (T101)");
    await click("Edit employee");
    await t
      .getByLabel("Firm", { exact: true })
      .selectOption({ label: "Example Consulting" });
    await click("Save changes");
    await t.getByText("Example Consulting", { exact: true }).waitFor();
    await click("Attendance");
    const attendance = t.getByRole("table", { name: "Daily attendance" });
    const todayRow = attendance.locator('tr[data-date="' + day + '"]');
    await todayRow.getByRole("cell", { name: "08:55", exact: true }).waitFor();
    await todayRow.getByRole("cell", { name: "18:05", exact: true }).waitFor();
    if (day.slice(5, 7) !== "01") {
      await t.getByLabel("Attendance month").fill(day.slice(0, 4) + "-01");
      await attendance
        .locator('tr[data-date="' + day.slice(0, 4) + '-01-01"]')
        .waitFor();
      await t.getByLabel("Attendance month").fill(day.slice(0, 7));
      await todayRow.waitFor();
    }
    await t.getByRole("heading", { name: "Overtime & undertime" }).waitFor();
    await t
      .getByRole("img", { name: "Daily overtime and undertime comparison" })
      .waitFor();
    await snap("Employee-details");
    await click("Back to employee profile");
    await click("Personal details");
    await click("Edit details");
    await t.getByLabel("Aadhaar number or last four digits").fill("0000");
    await t.getByLabel("Bank account number").fill("0000012345");
    await t.getByLabel("Bank branch name").fill("Test branch");
    await click("Save details");
    await t.getByText("•••• 2345", { exact: true }).waitFor();
    await snap("Personal-details");
    await click("Back to employee profile");
    await click("Virtual ID");
    await t.getByRole("article", { name: "Virtual ID for Asha Rao" }).waitFor();
    await t
      .getByRole("button", { name: "Edit virtual ID for Asha Rao" })
      .click();
    await t.getByLabel("Designation").fill("Office Manager");
    await t.getByLabel("Blood group", { exact: true }).selectOption("O+");
    await click("Save ID details");
    await t
      .getByRole("article", { name: "Virtual ID for Asha Rao" })
      .getByText("O+", { exact: true })
      .waitFor();
    await click("Virtual IDs");
    await t.getByLabel("Search virtual IDs").fill("T101");
    await t
      .getByRole("article", { name: "Virtual ID for Asha Rao" })
      .getByText("Office Manager", { exact: true })
      .waitFor();
    await snap("Virtual-IDs");
    await click("Employees");
    await click("View details for Asha Rao (T101)");
    await click("Salary & payroll");
    await t.getByRole("heading", { name: "Employee salary details" }).waitFor();
    await click("Add grade");
    const gradeEditor = t.getByRole("region", { name: "Create salary grade" });
    await gradeEditor.waitFor({ state: "visible" });
    if (await t.locator("dialog").count())
      throw Error("Grade editor must be a dedicated page.");
    await gradeEditor
      .getByRole("heading", { name: "Create salary grade", exact: true })
      .waitFor();
    await t.getByLabel("Grade or designation").fill("SDE 1");
    await t.getByLabel("Base calculation").selectOption("monthly");
    await t.getByLabel("Monthly salary (₹)").fill("40000");
    await click("Add rule");
    await t.getByLabel("Rule name").fill("Fixed deduction");
    await t
      .getByLabel("Rule type 1", { exact: true })
      .selectOption("deduction");
    await t.getByLabel("Rate (₹)").fill("500");
    await click("Save salary grade");
    await t.getByLabel("Salary grade", { exact: true }).selectOption("SDE 1");
    await click("Save assignment");
    await t.getByText("₹39,500.00", { exact: true }).first().waitFor();
    await t.getByLabel("Extra earning (₹)").fill("1000");
    await t.getByLabel("Reason", { exact: true }).fill("Synthetic adjustment");
    await click("Save adjustment");
    await t.getByText("₹40,500.00", { exact: true }).first().waitFor();
    await click("Manage salary grades");
    await t
      .getByRole("button", { name: "Edit grade SDE 1", exact: true })
      .click();
    const editGrade = t.getByRole("region", { name: "Edit salary grade" });
    await editGrade.waitFor({ state: "visible" });
    await editGrade.getByLabel("Monthly salary (₹)").fill("42000");
    await editGrade.getByRole("button", { name: "Save salary grade" }).click();
    await editGrade.waitFor({ state: "hidden" });
    await click("Back to salary details");
    await t.getByText("₹42,500.00", { exact: true }).first().waitFor();
    await click("Add grade");
    await t.getByLabel("Grade or designation").fill("SDE 1");
    await t.getByLabel("Monthly salary (₹)").fill("1000");
    await click("Save salary grade");
    await t.getByText("This grade already exists.", { exact: false }).waitFor();
    await click("Cancel");
    await gradeEditor.waitFor({ state: "hidden" });
    await t.getByText("₹42,500.00", { exact: true }).first().waitFor();
    await t.getByLabel("Extra deduction (₹)").fill("50000");
    await click("Save adjustment");
    await t
      .getByText("Deductions exceed gross earnings.", { exact: false })
      .waitFor();
    await t.getByLabel("Extra deduction (₹)").fill("0");
    await click("Save adjustment");
    await t.getByText("₹42,500.00", { exact: true }).first().waitFor();
    await t
      .getByText("Deductions exceed gross earnings.", { exact: false })
      .waitFor({ state: "hidden" });
    const dailyPay = t.getByRole("table", { name: "Amounts earned by date" });
    await dailyPay.getByText("Payroll total", { exact: true }).waitFor();
    await dailyPay
      .locator("tfoot")
      .getByText("₹42,500.00", { exact: true })
      .waitFor();
    await dailyPay.getByText("Fixed deduction", { exact: true }).waitFor();
    await dailyPay.getByText("Synthetic adjustment", { exact: true }).waitFor();
    await dailyPay
      .locator("tbody tr[data-date]")
      .first()
      .scrollIntoViewIfNeeded();
    await snap("Daily-payroll");
    await t.getByLabel("Extra earning (₹)").fill("999");
    await click("Preview salary slip");
    const slipPreview = t.getByRole("region", { name: "Salary slip preview" });
    const document = slipPreview.getByRole("article", {
      name: "Salary slip document",
    });
    await document
      .getByRole("heading", { name: "Draft salary calculation" })
      .waitFor();
    await document.getByText("₹42,500.00", { exact: true }).waitFor();
    await document.getByText("Example Consulting", { exact: true }).waitFor();
    if (
      !(await slipPreview
        .getByRole("button", { name: "Approve and lock firm" })
        .isDisabled())
    )
      throw Error("Current payroll month must remain open");
    await slipPreview
      .getByText("Approval opens on", { exact: false })
      .waitFor();
    await slipPreview.getByLabel("Final net amount (₹)").fill("43000");
    await slipPreview
      .getByLabel("Override reason")
      .fill("Synthetic final amount");
    await slipPreview
      .getByRole("button", { name: "Save final amount" })
      .click();
    await document.getByText("₹43,000.00", { exact: true }).last().waitFor();
    await document
      .getByText("Final pay adjustment · Synthetic final amount", {
        exact: true,
      })
      .waitFor();
    await snap("Editable-payslip");
    await slipPreview
      .getByRole("button", { name: "Restore calculated salary" })
      .click();
    await document.getByText("₹42,500.00", { exact: true }).waitFor();

    await document
      .getByText(
        "Draft calculation. Payroll has not been approved and amounts may change.",
      )
      .waitFor();
    if (
      fs.existsSync(
        path.join(dir, "Salary-T101-" + day.slice(0, 7) + "-Draft.pdf"),
      )
    )
      throw Error("Opening the draft slip preview must not create a PDF");
    await snap("Salary-slip-draft-preview");
    await click("Back to salary details");
    await t.getByRole("heading", { name: "Employee salary details" }).waitFor();
    await t.getByLabel("Extra earning (₹)").fill("999");
    await click("Preview salary slip");
    await click("Back to salary details");
    if ((await t.getByLabel("Extra earning (₹)").inputValue()) !== "999")
      throw Error("Preview must retain unsaved form input when returning");
    await t.getByLabel("Extra earning (₹)").fill("1000");
    await click("Back to employee profile");
    await t
      .getByRole("heading", { name: "Employee details", exact: true })
      .waitFor();
    await t.getByText("Asha Rao", { exact: true }).first().waitFor();
    await click("Salary & payroll");
    await t.getByRole("heading", { name: "Employee salary details" }).waitFor();
    if (await t.getByLabel("Select payroll employee").count())
      throw Error("Profile payroll must stay scoped to that employee");
    await click("Back to employee profile");
    await t
      .getByRole("heading", { name: "Employee details", exact: true })
      .waitFor();
    await click("Payroll");
    await t
      .getByRole("button", { name: "Preview salary slip for Asha Rao" })
      .click();
    await document.getByText("₹42,500.00", { exact: true }).waitFor();
    await click("Back to payroll");
    await t
      .getByRole("heading", { name: "Monthly payroll", exact: true })
      .waitFor();
    await t.getByLabel("Select payroll employee").selectOption("T101");
    await t.getByRole("heading", { name: "Employee salary details" }).waitFor();
    await click("Back to payroll");
    await t
      .getByRole("heading", { name: "Monthly payroll", exact: true })
      .waitFor();
    await click("Employees");
    await click("View details for Asha Rao (T101)");
    await click("Leave history");
    await click("Manage leave");
    if (
      (await t.getByLabel("Employee", { exact: true }).inputValue()) !== "T101"
    )
      throw Error("Leave page did not keep the profile employee");
    await t.getByLabel("Search employees").fill("T125");
    await t.getByLabel("Employee", { exact: true }).selectOption("T125");
    await t.getByLabel("Search employees").fill("T101");
    await t.getByLabel("Employee", { exact: true }).selectOption("T101");
    await click("Edit allowance");
    await t.fill("[name=amount]", "12");
    await click("Save allowance");
    await t.getByText("12 paid days left").waitFor();

    const leaveDay = new Date(day.slice(0, 4) + "-01-01T12:00:00");
    if (leaveDay.getDay() === 0) leaveDay.setDate(2);
    const bookingDate = leaveDay.toLocaleDateString("sv-SE");
    if (bookingDate < day) {
      await click("Approve leave");
      await t.fill("[name=day]", bookingDate);
      await t.fill("[name=reason]", "Family event");
      await t.getByText("1 working day · 1 paid day used").waitFor();
      await snap("Leave-preview");
      await click("Approve leave");
      await t.getByText("11 paid days left").waitFor();
      await t
        .getByRole("table", { name: "Approved leave" })
        .getByText("Family event")
        .waitFor();
      await click("Profile");
      await click("Leave history");
      await t
        .getByRole("table", { name: "Approved leave" })
        .getByText("Family event")
        .waitFor();
      await click("Manage leave");
      await click("Cancel leave");
      await t
        .locator("[data-detail-page] input[name=reason]")
        .fill("Demo cancellation");
      await t
        .locator("[data-detail-page]")
        .getByRole("button", { name: "Confirm cancellation", exact: true })
        .click();
      await t.getByText("12 paid days left").waitFor();
    }
    await snap("Leave");
    await click("Employees");
    await click("Add employee");
    await t.fill("[name=id]", "TEST31");
    await t.fill("[name=name]", "Z Demo");
    await snap("Add-employee");
    await t
      .locator(
        "[data-detail-page] button[type=submit], [data-detail-page] footer button:last-child",
      )
      .first()
      .click();
    await t.waitForTimeout(1200);
    if ((await call("review")).people.length !== 31)
      throw Error("roster failed");
    await click("Reports");
    await t.locator("select").nth(0).selectOption("Weekly");
    await t.waitForTimeout(200);
    await t.locator("select").nth(1).selectOption("Sales");
    await t.waitForTimeout(200);
    await click("Excel");
    await click("CSV");
    await t.locator("select").first().selectOption("Monthly");
    await t.getByText("Monthly register", { exact: false }).first().waitFor();
    await snap("Register");
    await click("Month end");
    await t.getByRole("heading", { name: "Month-end review" }).waitFor();
    if (prior.slice(0, 4) === day.slice(0, 4) && !prior.endsWith("01-01")) {
      if (prior.slice(0, 7) !== day.slice(0, 7))
        await t.getByLabel("Review month").fill(prior.slice(0, 7));
      await t
        .getByLabel("Find records in this review")
        .fill("Who missed check-out?");
      await click("Find records");
      await t
        .getByText("Showing missing check-outs", { exact: false })
        .waitFor({ timeout: 22000 });
      await t.getByLabel("Find an employee", { exact: true }).fill("T102");
      const month = await call("monthReview", { month: prior.slice(0, 7) });
      if (
        !month.rows.some(
          (row) =>
            row.date === prior &&
            row.id === "T102" &&
            row.flags.includes("checkOut"),
        )
      )
        throw Error(
          "Test fixture is missing the previous day's incomplete shift",
        );
      const reviewRow = t
        .getByRole("table", { name: "Month-end records" })
        .locator('tr[data-date="' + prior + '"]')
        .filter({ hasText: "T102" });
      await reviewRow.getByRole("button", { name: "Draft reminder" }).click();
      await click("Draft with local AI");
      await t
        .locator("[data-detail-page]")
        .getByText(/Local AI draft|Standard draft/)
        .waitFor({ timeout: 22000 });
      const draft = await t.locator('textarea[name="message"]').inputValue();
      if (!draft.includes("Dev Kumar") || !draft.includes("missing check-out"))
        throw Error("Reminder lost the employee or attendance issue");
      if (/[\[\]{}]/.test(draft))
        throw Error("Reminder contains a placeholder");
      if (
        await t
          .getByRole("button", { name: "Open WhatsApp", exact: true })
          .isEnabled()
      )
        throw Error(
          "A missing demo phone number should block opening WhatsApp",
        );
      await click("Copy draft");
      if (copied !== draft)
        throw Error("The clipboard differs from the reviewed draft");
      await snap("Attendance-reminder");
      await click("Cancel");
      await click("Summarize for handover");
      await t
        .getByText("Handover summary", { exact: true })
        .waitFor({ timeout: 22000 });
      await snap("Month-end-review");
      await click("Export Excel");
      const date = prior.slice(0, 7) + "-01";
      if (!fs.existsSync(path.join(dir, "Attendance-" + date + ".xlsx")))
        throw Error("Month-end workbook missing");
    }
    await click("History");
    await snap("Audit-history");
    await click("Settings");
    await t.fill("[name=minimum]", "5");
    await t.fill("[name=allowance]", "45");
    await click("Save rules");
    if ((await call("review")).policy.allowance !== 45)
      throw Error("Break rules not saved");
    await snap("Rules");
    await click("Schedule");
    await click("Switch theme");
    if (
      await t
        .locator("html")
        .evaluate((html) => html.classList.contains("dark"))
    )
      throw Error("Light theme switch failed");
    await click("Switch theme");
    await click("Add shift");

    await t.fill("[data-detail-page] input[name=name]", "Night shift");
    await t.fill("[data-detail-page] input[name=start]", "21:00");
    await t.fill("[data-detail-page] input[name=end]", "06:00");
    await t.getByText("Ends next day", { exact: false }).waitFor();
    await snap("Night-shift");

    await t.locator("[data-detail-page] footer button:last-child").click();
    await t.waitForTimeout(1200);
    if ((await call("review")).shifts.length !== 2) throw Error("shift failed");
    if (
      !(await call("review")).shifts.some(
        (x) => x.start === "21:00" && x.end === "06:00",
      )
    )
      throw Error("night shift missing");
    await click("Today");
    await click("Correct Asha Rao");
    await t.fill("[data-detail-page] input[name=reason]", "Example correction");
    await click("Save correction");
    const approvalMonth = String(Number(day.slice(0, 4)) - 1) + "-01";
    const approvalDay = approvalMonth + "-31";
    await call("employee", {
      id: "PAY-DEMO",
      name: "Payroll Test Employee",
      department: "General",
      shift: "Standard",
      phone: "",
      joined: approvalDay,
    });
    await call("correct", {
      id: "PAY-DEMO",
      day: approvalDay,
      arrival: "09:15",
      departure: "18:15",
      reason: "Training payroll",
    });
    await call("salaryPlan", {
      plan: {
        grade: "Final salary grade",
        effective: approvalMonth,
        basis: "monthly",
        rate: 3500000,
        components: [
          {
            name: "Late arrival",
            kind: "deduction",
            basis: "lateDays",
            rate: 15000,
          },
        ],
      },
    });
    await call("salaryAssign", {
      id: "PAY-DEMO",
      effective: approvalMonth,
      grade: "Final salary grade",
      rate: null,
    });
    const secondFirm = (await call("review")).firms.find(
      (f) => f.name === "Example Consulting",
    );
    await call("employee", {
      id: "PAY-SECOND",
      name: "Second firm employee",
      department: "General",
      shift: "Standard",
      phone: "",
      joined: approvalDay,
      firmId: secondFirm.id,
    });
    await call("correct", {
      id: "PAY-SECOND",
      day: approvalDay,
      arrival: "09:00",
      departure: "18:00",
      reason: "Training second firm",
    });
    await call("personalSave", {
      id: "PAY-DEMO",
      patch: { bankAccount: "0000123456", ifsc: "TEST0000001" },
    });

    await click("Payroll");
    await t.getByLabel("Payroll month").fill(approvalMonth);
    await t.getByLabel("Select payroll employee").selectOption("PAY-DEMO");
    await click("Preview salary slip");
    await slipPreview
      .getByRole("heading", { name: "Final net salary" })
      .waitFor();
    await slipPreview
      .getByText("Late arrival · 1 × ₹150.00", { exact: true })
      .waitFor();
    await slipPreview
      .getByLabel("Waive attendance deductions for this month")
      .check();
    await slipPreview.getByLabel("Final net amount (₹)").fill("35000");
    await slipPreview.getByLabel("Override reason").fill("Giving full salary");
    await slipPreview
      .getByRole("button", { name: "Save final amount" })
      .click();
    await document
      .getByText("₹0.00 (₹150.00 waived)", { exact: true })
      .waitFor();
    await snap("Waived-deduction-payslip");
    await slipPreview
      .getByRole("button", { name: "Approve and lock firm" })
      .click();
    await document
      .getByRole("heading", { name: "Approved salary slip" })
      .waitFor();
    await click("Back to salary details");
    await click("Back to payroll");
    const firmPicker = t.getByLabel("Payroll firm");
    await firmPicker.selectOption({ label: "Main Office · Approved" });
    await t
      .getByRole("heading", { name: "Approved payroll", exact: true })
      .waitFor();
    await click("Export payroll Excel");
    if (
      !fs.existsSync(
        path.join(dir, "Payroll-" + approvalMonth + "-Main-Office.xlsx"),
      )
    )
      throw Error("Approved firm payroll Excel missing");
    await click("Payment export");
    await click("Accounting report");
    const paymentBook = new (require("exceljs").Workbook)();
    await paymentBook.xlsx.readFile(
      path.join(dir, "Salary-Payments-" + approvalMonth + "-Main-Office.xlsx"),
    );
    if (
      paymentBook.getWorksheet("Bank transfer queue").getCell("D2").value !==
      "0000123456"
    )
      throw Error("Firm payment queue missing bank account");
    if (paymentBook.getWorksheet("Bank transfer queue").rowCount !== 2)
      throw Error("Payment queue included another firm's employee");
    const accountingBook = new (require("exceljs").Workbook)();
    await accountingBook.xlsx.readFile(
      path.join(
        dir,
        "Payroll-Accounting-" + approvalMonth + "-Main-Office.xlsx",
      ),
    );
    const journal = accountingBook.getWorksheet("Payroll journal").lastRow;
    if (journal.getCell(5).value !== journal.getCell(6).value)
      throw Error("Accounting journal is not balanced");
    await snap("Firm-payroll-approved");

    await t.getByLabel("Select payroll employee").selectOption("PAY-DEMO");
    await t.getByText("Approved and locked salary", { exact: false }).waitFor();
    await t
      .getByLabel("Payment reference (optional)")
      .fill("Synthetic payment");
    await click("Record as paid");
    await t.getByText("Paid · ₹35,000.00", { exact: true }).waitFor();
    await dailyPay
      .locator("tfoot")
      .getByText("₹35,000.00", { exact: true })
      .last()
      .waitFor();
    await click("Preview salary slip");
    await document
      .getByRole("heading", { name: "Approved salary slip" })
      .waitFor();
    await document.getByText("Synthetic payment", { exact: true }).waitFor();
    await document.getByText("₹35,000.00", { exact: true }).first().waitFor();
    if (
      fs.existsSync(path.join(dir, "Salary-PAY-DEMO-" + approvalMonth + ".pdf"))
    )
      throw Error("Opening the approved slip preview must not create a PDF");
    await snap("Salary-slip-approved-preview");
    await click("Download PDF");
    await slipPreview.getByText("Salary slip saved.").waitFor();
    if (
      !fs.existsSync(
        path.join(dir, "Salary-PAY-DEMO-" + approvalMonth + ".pdf"),
      )
    )
      throw Error("Salary PDF missing");
    await click("Back to salary details");
    await click("Mark unpaid");
    await t
      .getByLabel("Reason for marking unpaid")
      .fill("Synthetic correction");
    await click("Confirm unpaid");
    await t.getByText("Unpaid · ₹35,000.00", { exact: true }).waitFor();
    await snap("Payroll-approved");
    await click("Back to payroll");
    await firmPicker.selectOption(secondFirm.id);
    await t.getByText("Payroll needs review", { exact: true }).waitFor();
    if (
      !(await t
        .getByRole("button", { name: "Approve and lock firm", exact: true })
        .isDisabled())
    )
      throw Error("Unassigned second firm should remain unapproved");
    await t.getByLabel("Select payroll employee").selectOption("PAY-SECOND");
    await t
      .getByLabel("Salary grade", { exact: true })
      .selectOption("Final salary grade");
    await click("Save assignment");
    await click("Back to payroll");
    await click("Approve and lock firm");
    await t
      .getByRole("heading", { name: "Approved payroll", exact: true })
      .waitFor();
    await firmPicker.selectOption("");
    await t
      .getByText("All included firms are approved and locked.", { exact: true })
      .waitFor();
    await snap("Firm-payroll-all-approved");
    await click("Payroll");
    await t
      .getByRole("heading", { name: "Monthly payroll", exact: true })
      .waitFor();
    for (const pageName of [
      "Today",
      "Employees",
      "Firms",
      "Virtual IDs",
      "Schedule",
      "Leave",
      "Reports",
      "Month end",
      "Payroll",
      "History",
      "Settings",
    ]) {
      await click(pageName);
      await t
        .getByRole("region", { name: "What you can do" })
        .first()
        .waitFor({ state: "visible" });
      if (await t.locator("dialog").count())
        throw Error("Unexpected popup on " + pageName);
    }
    await click("Lock screen");
    console.log(
      fs.readdirSync(dir),
      await rpc({ op: "review" }).then((r) => r.error),
    );
  } finally {
    await b.close();
    close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
