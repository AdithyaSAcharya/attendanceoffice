# Delivery plan
1. Single workstation, one administrator, local Windows time, one same-day shift per person. Model departments and reusable shifts with employee assignments. Snapshot planned minutes on first attendance. Monday weeks, local calendar months. On off days all worked minutes are overtime. Otherwise overtime counts after shift end, limited to time worked. Missing punches remain open.
2. Isolate renderer with preload and one validated IPC protocol. Main checks admin timeout, hashes credentials and owns SQLite. Encrypt templates with OS protection and authenticate backup before restore. Separate synthetic and live profiles.
3. Implement kiosk with explicit direction, reject repeat entry and unknown fingers. Implement device probe, capture and linear offline matching in isolated vendor process. Fail closed without runtime. Benchmark at actual roster size.
4. Build roster, schedule, attendance review, corrections with atomic audit, local exports, manual messaging and recovery. Test boundaries and malformed inputs.
5. Windows CI builds unsigned installer. Before rollout compile bridge with vendor headers, check redistribution terms, sign binaries, test disconnected operation, enrollment and duplicate rejection with consenting testers on site, measure false accepts/rejects, verify backup recovery and upgrade on disposable Windows account. Require workstation access controls, retention policy and local privacy review before pilot.

## 0.2 office pilot
Keep the device boundary intact. Add audited administrator punches, effective-dated roster snapshots and scoped reports, password rotation, daily local recovery copies and a dashboard with distinct daily and period views. Retain v1 backup restore. Never infer historical assignments before the upgrade. Test a 30-person roster and denied writes.

## 0.4 audit and Mac preview
Require a named session and an explanation per manual punch. Persist immutable event context alongside the old history without backfilling unknown identities. Record registration, removal and matched or failed scanner attempts without biometric material. Keep a named holiday with each first punch. Preview on Mac only in the training profile.

## 0.5 overnight shifts
Use the local shift start date for grouping, payroll minutes and holidays. Track calendar dates separately for both punches. Rebuild the two legacy SQLite constraints transactionally while retaining existing keys and rows. Handle morning departures and late arrivals in a single main-process path for manual and reader input. Flag unclosed previous records and provide an employee totals worksheet. Mask password fields independently by default.

## 0.6 time and leave
Add dated net-work rules and one annual balance per employee. Validate leave ranges atomically, skipping rest days. Separate lunch events from shift punches, audit changes and allow corrections. Generate the same register codes for screen and workbook. Refresh encrypted daily snapshots independently of admin login. Test upgrades, recovery, overnight breaks, limits and calendar boundaries.

## 0.7 breaks and removable storage
Move v5 lunches into individually editable break intervals, preserve old backup imports and validate overlap and minimum duration in main. Track seconds and round combined deductions once. Warn for open breaks past the allowance or shift end, and show excess in reports. Bind an optional external encrypted copy to an admin-selected directory and retry missing drives without blocking local recovery.
