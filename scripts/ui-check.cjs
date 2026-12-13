const path = require("path"),
  fs = require("fs"),
  { chromium } = require("playwright-core");
const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "office-"));
let win, handler, close;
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
    showSaveDialog: (_, opt) => ({ filePath: path.join(dir, opt.defaultPath) }),
  },
};
new Function("require", "__dirname", fs.readFileSync("out/main.cjs", "utf8"))(
  (k) => (k === "electron" ? electron : require(k)),
  path.resolve("out"),
);
const rpc = (r) =>
  handler(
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
    await t.addInitScript("window.clock={invoke:r=>window.desktop(r)}");
    const password = "test-office-only";
    await call("setup", { password, operator: "Test admin" });
    const day = new Date().toLocaleDateString("sv-SE");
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
        joined: day,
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
    await call("shift", {
      name: "Standard",
      start: "09:00",
      end: "18:00",
      off: "",
    });
    await call("holiday", { day, name: "Office holiday" });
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
    await snap("Holiday");
    await t.getByRole("combobox").selectOption("Holiday");
    if ((await t.locator("tbody tr").count()) !== 24)
      throw Error("Holiday filter");
    await t.getByRole("combobox").selectOption("All");
    await click("Check in");
    await t.fill("[name=reason]", "Approved office duty");
    await snap("Manual-reason");
    await click("Confirm check-in");
    await t.locator("dialog").waitFor({ state: "hidden" });
    if (!(await call("review")).today.find((x) => x.id === "T103").arrival)
      throw Error("manual failed");
    await click("Employees");
    await click("Add employee");
    await t.fill("[name=id]", "TEST31");
    await t.fill("[name=name]", "Z Demo");
    await snap("Add-employee");
    await t
      .locator("dialog button[type=submit], dialog footer button:last-child")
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
    await click("History");
    await snap("Audit-history");
    await click("Settings");
    await click("Schedule");
    await click("Switch theme");
    await click("Add shift");

    await t.fill("dialog input[name=name]", "Night shift");
    await t.fill("dialog input[name=start]", "21:00");
    await t.fill("dialog input[name=end]", "06:00");
    await t.getByText("Ends next day", { exact: false }).waitFor();
    await snap("Night-shift");

    await t.locator("dialog footer button:last-child").click();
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
    await t.fill("dialog input[name=reason]", "Example correction");
    await click("Save correction");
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
