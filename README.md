# Clockdesk 0.7.0 • Windows x64 pilot

This build is for evaluation with synthetic records. The Windows installer is unsigned. No vendor binaries are shipped. The packaged Windows workstation disables simulation. Without an approved scanner bridge you can manage staff and record manual punches directly in Today, but fingerprint actions are unavailable.

## Install and try

1. Test on a disposable Windows 11 x64 profile. Verify the installer hash against the delivery notes. Follow your organization's policy on unsigned software. Run the NSIS installer as the station user. Enter the operator name and create a unique administrator password of 12–128 characters on first launch before giving staff access. There is no remote reset.
2. Add departments, holidays and shifts in Schedule. Tick the weekly days off. Choose Edit to update a shift. Save holidays before the first punch of the day. In Employees, add TEST01, Test Operator, leave phone blank and select a shift. Use stable employee IDs. Archiving removes the current fingerprint.
3. Use Today to find the employee, enter a reason and confirm Check in. Wait until the next minute and confirm Check out. Use Edit for changes and supply a reason. History shows the audit history. Choose a daily, weekly or monthly period in Reports, optionally filter by department and employee, then export. Times are local and minute-resolution. Exported durations are minutes. Dates before the employee start date are unsupported. Open punches require review. The weekly period starts Monday.
4. Lock before leaving the desk. On an equipped station click Check in or Check out, then touch the reader. Use Refresh after reconnecting. Enrollment requires an administrator. A new finger requires removing the old one. One template per employee.
5. For messaging, enter digits with country code. WhatsApp opens a prefilled external draft only after administrator action. This transfers the number and message to WhatsApp and requires connectivity. Send manually. Attendance, reports and exports require no network.
6. Under Settings save a .clock file before every upgrade. Test recovery under the same Windows account on the same machine. Restore replaces records, audit history and password. Clockdesk refreshes an encrypted local snapshot at startup, every minute when changed, on admin review and on normal exit. It keeps seven dates in daily-copies on the same disk. Save an extra external copy after work. A before-restore copy is retained in userData. Protect old backups and delete on schedule. Restore is limited to 256 MiB. A lost Windows profile can make backups unreadable.

## Development and delivery

Use Node 24 x64 and npm with the lockfile in this directory. Run npm ci, npm test, npm start. Initial dependency and Electron downloads require internet. Development uses training.sqlite, never the live database. Create TEST01, enroll it, lock, type TEST01 on the training station, check in, wait for the next minute and check out. Use only synthetic examples.

Run npm run dist on Windows for release/Clockdesk-0.7.0-x64.exe. SQLite uses the bundled Windows Node-API binary. The workflow runs on a main push or manual dispatch when the extracted directory is the repository root. Download Clockdesk-Windows-x64 from Actions. CI builds without a reader unless provisioned separately. Never check in employee data, passwords, device samples, drivers or SDKs. See docs/scanner.md.

The installer stores records outside program files in Electron userData under the current profile (%APPDATA%/Clockdesk/attendance.sqlite). Preserve appId, product name, profile and userData. Install over the prior version. The schema creates missing tables in a transaction and rejects newer versions. Verify counts, password, enrollment and audit before and after an upgrade on a test profile. Schema 3 adds audit context and holiday labels. Version 2 adds effective-dated assignments and accepts version 1 backups. The synthetic database migration test covers the original schema. Installation over a prior Windows build still requires verification.

## Security and operational limits

- One administrator, one workstation, one interval per employee per shift start date. Multiple unpaid breaks per shift. Payroll calculations use integer paise. Multi-site sync is unavailable. Off days count all work as overtime. Historical assignments are seeded from the available roster at upgrade, then recorded by day. Earlier unrecorded roster changes cannot be reconstructed. Same-day edits replace that day’s assignment. The first recorded punch fixes the shift times and off-day rule for that record. Missing days use the saved roster and holiday calendar. Archiving stops future absence rows.
- Electron isolates the renderer. Main validates requests with Zod, uses scrypt for passwords and protects templates and backups via Electron safeStorage on Windows. The SQLite database itself and CSV/XLSX exports are not fully encrypted. Use a restricted Windows account, BitLocker, protected backup media and kiosk controls. Anyone with unrestricted access as that Windows user could read or alter records. Audit is local and not tamper-proof. Set the workstation clock and time zone correctly.
- The local React primitives follow the shadcn/ui source pattern with Tailwind, Radix Slot and CVA. No external assets are loaded. Tests use real SQLite and ExcelJS but substitute the Electron window, dialogs and encryption API. They do not verify DPAPI, hardware or installed Windows behavior.
- Release gates include vendor integration, supervised on-site verification, access-control and retention review, signed binaries, tested recovery and upgrade, and Windows acceptance. Enable signing and executable metadata in the release configuration before distributing broadly.

The evaluation package was cross-built on Linux using Electron Builder’s built-in uninstaller extractor in place of Wine. The Windows CI workflow uses the standard Windows packaging path.

## 0.3 interface checks

The Today cards toggle roster filters. Click a selected card again to reset it. Use the search box for a name, department or ID. In Reports, filters apply immediately. Edit always targets the day and employee on the selected row. History displays old and new times. Settings separates saving a backup from replacing the database. Press Escape to dismiss a dialog.

For an optional browser smoke test, run npm run build, install playwright-core locally with npm install --no-save playwright-core and set CHROME_PATH to a Chromium executable. Run node scripts/ui-check.cjs from the project root. This exercises the built renderer with a temporary synthetic SQLite database and mocked Electron services. It writes three screenshots to the working directory. It does not certify the Windows runtime.

## 0.4 changes

See docs/testing-mac.md for the Mac training preview. Manual check-in and check-out require an explanation. History includes the event time, attendance date, employee, method, operator and computer username. A matched self-service punch credits the employee. Unknown attempts remain unidentified. Operator names are self-reported under one shared admin password. Earlier entries have no retroactive operator attribution. A holiday recorded before the first punch is saved with that day’s attendance. The date is counted as overtime when completed. Holidays added after a punch do not retroactively change previous calculations. Restore replaces local history with the selected snapshot. Save a backup before upgrading. Version 3 reads both v1 and v2 backups.

The Mac preview is cross-packaged using the Electron Darwin distribution with architecture-specific SQLite libraries and ad-hoc signatures. No physical reader is enabled there. The Windows package uses the existing reader integration boundary and manual fallback. Neither desktop build has been executed on its target OS in this environment.

## Working overnight

Back up before upgrading. In Schedule → Shifts add a shift from 21:00 to 06:00. Check the next-day indicator, choose weekly days off and save. Assign it through Employees. An earlier end time means tomorrow. Equal times are invalid.

A Monday night shift ends Tuesday morning and belongs to Monday for reports, holidays and weekly days off. Check out before the next shift starts. Review missing check-outs and correct the actual dates and times with a reason. Excel includes employee totals. Use the eye button to check password spelling privately.

## Leave, lunch and attendance rules

- Settings → Attendance rules applies from today's shift start date. Defaults are 240 net minutes for half credit, 480 for a full day and zero grace. Lateness is the positive difference between first arrival and scheduled start less grace. For example 09:12 against 09:00 with five minutes of grace gives seven minutes late. Earlier dates retain the rule applicable then. Dates before the first rule use the defaults.
- Choose Check in, then repeat Lunch out and Lunch in as needed. From Today or Reports, use Breaks to correct, add or remove individual intervals with a reason. Check-out requires a closed lunch if started. Breaks are subtracted from worked time and any overlapping overtime.
- Leave → select employee and calendar year → Save allowance. New allowances start at zero. Approve whole days against the annual shared balance for casual, sick and annual leave, or use unpaid leave. Future bookings count immediately. No automatic rollover. Use separate requests across years. Skip rest days and cancel a booked date before recording work on it. Cancellation restores paid balance.
- Reports → Monthly includes the register in Excel and on screen. P present, A absent, L approved leave, H holiday, WO weekly off, HD half day, S below half-day minimum for review, O open, … pending. Blank dates are outside the reporting period or employment. Off-day work shows attendance and the detailed row records overtime. Days attended counts dates with an arrival, including incomplete shifts. This is not a payroll calculation.
- Schema 6 retains earlier backups. Daily backups run while Clockdesk is open, including when the admin is locked. Keep separate external backups for disk failure.

## Break settings and external recovery

In Settings set Minimum per break (default 0 for immediate return) and Total break allowance (default 60 minutes per shift). Both use the shift start date. Lunch punches use seconds. Combined completed breaks round to the nearest minute once per shift for work and excess totals. The CSV and Excel detail sheets include exact break and excess seconds. All unpaid breaks reduce work. Excess is informational and does not cause a second deduction. An administrator warning appears when an open break reaches the allowance or scheduled shift end. An unfinished break blocks check-out until returned or corrected. No automatic punch or message is sent.

Choose external folder in Settings and select a directory on the attached drive. Clockdesk creates a dedicated folder and saves one encrypted .clock file per date. While the app runs it retries missing folders every minute and updates changed copies. Use Refresh to check status. Keep the folder name and drive path stable. A disconnected drive does not receive missed dates retroactively. Stop external backups disconnects the folder and leaves its files in place. Manage free space on the drive. To restore use Settings → Choose backup and select the desired file under the original computer and OS account. Test restoration on disposable data before rollout. This is not portable recovery for loss of that OS account.

## Month-end review and local assistant

Open Month end and choose a month and department. Needs attention lists missing check-outs after scheduled shift end and overdue break returns. Open the existing attendance or break editor from the affected row, then export Excel or CSV from the same selection. Exports include the entire selected period and department.

For optional AI wording and record search, run Ollama on the workstation in local-only mode and install the local model with ollama pull qwen3.5:2b-q4_K_M. Clockdesk calls the loopback API. The handover summary uses counts from Clockdesk, and record search chooses among the review filters. Built-in drafts and summaries are available when the model is unavailable.

Select Draft reminder on an open issue, then edit or copy the draft. Open WhatsApp is available after saving a phone number for that employee. The administrator reviews and sends the message from WhatsApp.


## Employee profiles and payroll

Open Employees and select an employee to see their monthly attendance, approved leave, personal and bank details, and salary. Personal details are stored separately using the operating system encryption service, with identification and account numbers masked on screen.

In Payroll choose a month, create or edit a salary grade, and assign that grade to an employee. Choose a fixed monthly, employed-calendar-day, payable-working-day, payable-calendar-day, daily, or hourly base, then add earning and deduction rules. The breakdown uses attendance, approved leave, recorded work and overtime, and the configured late-arrival grace. Individual rate overrides and adjustments are available. Grade and assignment versions apply from the selected effective month. Current-month calculations are provisional. Open or overdue attendance, unassigned grades and negative net salary are flagged for review. Regular shifts before their scheduled end do not trigger overdue payroll warnings. Fixed monthly pay credits the entire base if an employee was employed during any part of the month. The employed-calendar-day option prorates the base for joining or leaving mid-month and leaves attendance deductions to the configured rules. The payable working-day or calendar-day option also prorates salary for absence, half days and unpaid leave. Fixed pay can use configured absence, half-day, short-hours, unpaid-equivalent, early-departure and excess-break rules. Hourly pay includes all completed work hours; configure overtime additions as premiums when appropriate. Each monetary line rounds to the nearest paise. Review grades and actual pay policies before payment. Draft payroll history recalculates from dated assignments and attendance until approved. Statutory filing is outside this version.

Schema 7 adds personal details and payroll tables. Existing attendance, fingerprint records and older backups are retained during migration. Backups with these fields use the existing encrypted profile-specific recovery process.


## Virtual employee IDs

Open Virtual IDs to find an employee card by name, employee ID or department. The same card is available under Employees → employee profile → Virtual ID. The card uses the unique existing employee ID and live employee name, department and contact details. Edit the designation and blood group, and upload, replace or remove a JPG or PNG photo up to 8 MB. Photos are resized and stored with the encrypted card details in the local profile. The card details are available to signed-in administrators. Schema 8 retains prior attendance, payroll and backup compatibility.


## Payroll approval, Excel, salary slips and payments

Choose a completed calendar month in Payroll. Check the totals and resolve missing salary grades, incomplete attendance and negative net salaries. **Approve and lock** captures the employee amounts, salary grade versions, attendance inputs and line-by-line earnings and deductions. Later attendance corrections and salary grade changes do not change the approved month. Approval is final, so review the figures before confirming.

Use **Export payroll Excel** to save a workbook with payroll totals, individual earnings and deductions, attendance quantities and payment status. Select an employee or use the PDF action beside their name to save a salary slip. Unapproved exports are clearly marked draft.

In an approved month, select an employee and use **Record as paid** to record the full salary amount after payment. Enter the payment date, method and optional reference. Edit the payment details or use **Mark unpaid** with a reason to correct a mistaken record. Clockdesk tracks the payment record locally. Schema 9 stores approved snapshots and payment records and supports restoring earlier backups.


## Page navigation

Each workspace page includes a short guide to available actions. The employee profile links to separate attendance, leave history, personal details, virtual ID and salary pages. Open the employee profile to enroll or remove a fingerprint, send a manual WhatsApp message, or archive or reactivate an employee. Employee, attendance, shift, holiday, department, password, leave-allowance, salary-grade and ID-card editors open as full pages with Back and Cancel actions. Choose Manage salary grades to review pay structures, or select an employee to open their salary details. Native file selection and final destructive-action confirmations remain available.
