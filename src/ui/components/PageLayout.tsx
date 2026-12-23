import { useEffect, useId, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, CircleHelp } from "lucide-react";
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
  Firms: {
    description:
      "Maintain employer names and see which employees belong to each firm.",
    actions: [
      "Create or update a firm's name",
      "Assign a firm from each employee's profile",
      "Use the firm heading on salary slips",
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
      "Filter by employee or department and compare overtime and undertime",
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
      "Select a firm and approve its completed payroll",
      "Export firm payment registers and accounting reports",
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
  firm: {
    description:
      "Set the employer name used in employee records and new salary slips.",
    actions: [
      "Enter the firm's name",
      "Save and assign the firm from employee profiles",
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
    <section aria-label="What you can do" className="page-guide">
      <details>
        <summary>
          <CircleHelp size={17} className="guide-icon" />
          <span className="guide-title">What you can do</span>
          <span className="guide-description">{guide.description}</span>
          <ChevronDown size={15} className="guide-chevron" />
        </summary>
        <ul>
          {guide.actions.map((action) => (
            <li key={action}>{action}</li>
          ))}
        </ul>
      </details>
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
      className={"detail-page space-y-5 " + (wide ? "" : "max-w-4xl")}
    >
      <Button
        type="button"
        variant="ghost"
        className="detail-back -ml-2 h-8"
        disabled={busy}
        onClick={onBack}
      >
        <ArrowLeft size={17} /> {backLabel}
      </Button>
      <div>
        <h2 id={heading} className="detail-title">
          {title}
        </h2>
        {context && <p>{context}</p>}
      </div>
      <PageGuide guide={guide} />
      {children}
    </section>
  );
}
