import { useEffect, useId, type ReactNode } from "react";
import { ArrowLeft, Check, Info } from "lucide-react";
import { Button } from "./ui";

export type Guide = { description: string; actions: string[] };

export const pageGuides: Record<string, Guide> = {
  Attendance: {
    description:
      "Track who is at work and resolve today's attendance exceptions.",
    actions: [
      "See arrivals, departures and late employees",
      "Record check-ins, check-outs and breaks",
      "Review missing punches and correct times",
    ],
  },
  Employees: {
    description: "Manage your employee directory and individual records.",
    actions: [
      "Add or edit employees and work assignments",
      "Open attendance, leave, personal and salary details",
      "Enroll fingerprints and manage employment status",
    ],
  },
  "Virtual IDs": {
    description: "Manage employee identification cards in one place.",
    actions: [
      "Search cards by name, ID or department",
      "Update photo, designation and blood group",
      "View active and archived employee IDs",
    ],
  },
  Schedule: {
    description: "Set the office calendar and working arrangements.",
    actions: [
      "Create shifts and weekly working days",
      "Manage departments",
      "Add and maintain office holidays",
    ],
  },
  Leave: {
    description:
      "Track employee leave and approve requests against available balances.",
    actions: [
      "Choose an employee and year",
      "Set annual paid leave allowances",
      "Approve, review or cancel leave bookings",
    ],
  },
  Reports: {
    description:
      "Review historical attendance and generate records for the office.",
    actions: [
      "Choose daily, weekly or monthly attendance",
      "Filter by employee or department",
      "Export Excel or CSV and correct attendance",
    ],
  },
  "Month end": {
    description:
      "Review attendance exceptions before completing monthly records.",
    actions: [
      "Find missing check-outs, breaks and late arrivals",
      "Correct attendance records and draft reminders",
      "Review and export the selected month",
    ],
  },
  Payroll: {
    description:
      "Calculate salary from employee pay rules and attendance, then complete monthly payroll.",
    actions: [
      "Configure salary grades and individual adjustments",
      "Review and approve a completed month",
      "Export Excel, salary slips and record payments",
    ],
  },
  History: {
    description: "Review changes recorded on this workstation.",
    actions: [
      "Search employee and operator activity",
      "Review attendance corrections, enrollment and payroll events",
      "Check previous values, changed values and reasons",
    ],
  },
  Settings: {
    description: "Manage attendance policies and keep local records protected.",
    actions: [
      "Set work-day, grace and break rules",
      "Save, restore and configure external backups",
      "Change the administrator password",
    ],
  },
  "Employee details": {
    description: "Review an employee's profile and manage individual records.",
    actions: [
      "Check work assignment and enrollment",
      "Explore attendance, leave and personal details",
      "Open their virtual ID and salary information",
    ],
  },
};

export const detailGuides: Record<string, Guide> = {
  employee: {
    description:
      "Enter the employee's identity, joining date and office assignment.",
    actions: [
      "Use a unique employee ID",
      "Choose the department and shift",
      "Add a contact number for messages if available",
    ],
  },
  manual: {
    description: "Record the selected attendance action for this employee.",
    actions: [
      "Check the employee and work date",
      "Enter the reason for the manual punch",
      "Confirm to update attendance and history",
    ],
  },
  correct: {
    description:
      "Update the saved attendance times for the selected work date.",
    actions: [
      "Enter accurate check-in and check-out times",
      "Check next-day dates for overnight shifts",
      "Provide a reason to record the correction in History",
    ],
  },
  lunch: {
    description:
      "Review and correct the employee's individual break intervals.",
    actions: [
      "Select an existing break or add one",
      "Enter valid break start and return times",
      "Record the correction reason",
    ],
  },
  cancelLeave: {
    description: "Review the selected leave booking before cancelling it.",
    actions: [
      "Verify the employee and date",
      "Enter a reason",
      "Restore the paid leave balance when applicable",
    ],
  },
  message: {
    description:
      "Prepare a message for the employee and review it before opening WhatsApp.",
    actions: [
      "Edit the message",
      "Copy the draft when needed",
      "Open WhatsApp to send manually",
    ],
  },
  shift: {
    description:
      "Set the working hours and weekly days off for a reusable shift.",
    actions: [
      "Set start and end times",
      "Use an earlier end time for overnight shifts",
      "Choose weekly days off",
    ],
  },
  department: {
    description: "Add a department for organizing employees and reports.",
    actions: [
      "Enter a unique department name",
      "Assign employees through their profiles",
    ],
  },
  holiday: {
    description: "Add a dated holiday to the office calendar.",
    actions: [
      "Choose the date and enter a name",
      "Save before recording attendance for that holiday",
    ],
  },
  password: {
    description: "Update the password used to access administrator pages.",
    actions: [
      "Enter the current password",
      "Choose and confirm a new password",
      "Sign in again after saving",
    ],
  },
};

export function PageGuide({ guide }: { guide: Guide }) {
  return (
    <section
      aria-label="What you can do"
      className="rounded-xl border border-teal-100 bg-teal-50/60 px-4 py-3 dark:border-teal-900 dark:bg-teal-950/35"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 text-teal-700 dark:text-teal-300">
          <Info size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="mb-1 text-sm font-semibold text-teal-950 dark:text-teal-100">
            What you can do
          </h2>
          <p className="text-sm text-slate-700 dark:text-slate-300">
            {guide.description}
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-700 dark:text-slate-300">
            {guide.actions.map((action) => (
              <li key={action} className="flex items-start gap-1.5">
                <Check
                  size={13}
                  className="mt-0.5 shrink-0 text-teal-700 dark:text-teal-300"
                />{" "}
                <span>{action}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function DetailPage({
  title,
  context,
  guide,
  backLabel,
  onBack,
  busy = false,
  children,
  wide = false,
}: {
  title: string;
  context?: string;
  guide: Guide;
  backLabel: string;
  onBack: () => void;
  busy?: boolean;
  children: ReactNode;
  wide?: boolean;
}) {
  const heading = useId();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <section
      data-detail-page="true"
      aria-labelledby={heading}
      role="region"
      className={"space-y-5 " + (wide ? "" : "max-w-4xl")}
    >
      <Button
        type="button"
        variant="ghost"
        className="-ml-2 h-9"
        disabled={busy}
        onClick={onBack}
      >
        <ArrowLeft size={17} /> {backLabel}
      </Button>
      <div>
        <h2 id={heading} className="text-2xl font-semibold tracking-tight mb-1">
          {title}
        </h2>
        {context && <p>{context}</p>}
      </div>
      <PageGuide guide={guide} />
      {children}
    </section>
  );
}
