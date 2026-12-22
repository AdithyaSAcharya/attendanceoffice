import { useState } from "react";
import { ArrowUpRight, Search, Plus } from "lucide-react";
import { dateKey, type LeaveRange } from "../shared/domain";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import { LeaveApproval, type LoadLeavePreview } from "./LeaveApproval";
import { LeaveHistory } from "./LeaveHistory";
import { DetailPage, PageGuide, pageGuides } from "./components/PageLayout";
import {
  employeeMatches,
  leaveBalance,
  type EmployeeData,
  type LeaveBooking,
} from "./employeeData";

type LeavePageProps = {
  data: EmployeeData;
  initialEmployee: string;
  initialYear: string;
  busy: boolean;
  loadPreview: LoadLeavePreview;
  onExpired: () => void;
  onProfile: (id: string) => void;
  onApprove: (request: LeaveRange & { reason: string }) => Promise<boolean>;
  onAllowance: (request: {
    id: string;
    year: string;
    amount: number;
  }) => Promise<boolean>;
  onCancel: (booking: LeaveBooking) => void;
};

export function Leave({
  data,
  initialEmployee,
  initialYear,
  busy,
  loadPreview,
  onExpired,
  onProfile,
  onApprove,
  onAllowance,
  onCancel,
}: LeavePageProps) {
  const currentYear = dateKey().slice(0, 4);
  const [id, setId] = useState(
    initialEmployee || data.people.find((person) => person.active)?.id || "",
  );
  const [year, setYear] = useState(initialYear || currentYear);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("employee");
  const [view, setView] = useState<"overview" | "approval" | "allowance">(
    "overview",
  );
  const selected = data.people.find((person) => person.id === id);
  const people = data.people.filter((person) => employeeMatches(person, query));
  const years = [
    ...new Set([
      String(Number(currentYear) - 1),
      currentYear,
      String(Number(currentYear) + 1),
      year,
      ...data.leaves.map((booking) => booking.day.slice(0, 4)),
      ...data.allowances.map((entry) => entry.year),
    ]),
  ].sort((a, b) => b.localeCompare(a));
  const balance = leaveBalance(data, id, year);
  const bookings = data.leaves.filter(
    (entry) =>
      entry.day.startsWith(year) && (scope === "all" || entry.id === id),
  );

  if (view === "approval" && selected)
    return (
      <DetailPage
        title="Approve employee leave"
        context={selected.name + " · " + year}
        guide={{
          description:
            "Book approved leave and verify the remaining paid leave balance before saving.",
          actions: [
            "Choose the leave dates and type",
            "Review working days and paid-day balance",
            "Enter the reason and approve",
          ],
        }}
        backLabel="Back to leave"
        onBack={() => setView("overview")}
        busy={busy}
      >
        <LeaveApproval
          key={id + year}
          employee={selected}
          year={year}
          revision={data}
          {...{ busy, loadPreview, onExpired }}
          onApprove={async (request) => {
            const saved = await onApprove(request);
            if (saved) setView("overview");
            return saved;
          }}
        />
      </DetailPage>
    );
  if (view === "allowance" && selected)
    return (
      <DetailPage
        title="Edit leave allowance"
        context={selected.name + " · " + year}
        guide={{
          description:
            "Set the employee’s annual paid leave allowance for the selected year.",
          actions: [
            "Review already booked paid leave",
            "Enter the paid days available for the year",
            "Save the allowance to update the leave balance",
          ],
        }}
        backLabel="Back to leave"
        onBack={() => setView("overview")}
        busy={busy}
      >
        <Card className="max-w-xl space-y-4">
          <div className="rounded-lg bg-teal-50 dark:bg-teal-950 p-4">
            <p className="text-sm">Current allowance</p>
            <p className="font-semibold text-lg text-slate-900 dark:text-slate-100">
              {balance.used} booked of {balance.allowance} days
            </p>
          </div>
          <form
            className="stack"
            key={id + year + balance.allowance}
            onSubmit={async (event) => {
              event.preventDefault();
              const amount = Number(
                new FormData(event.currentTarget).get("amount"),
              );
              if (await onAllowance({ id, year, amount })) setView("overview");
            }}
          >
            <label>
              Paid days per year
              <Input
                name="amount"
                type="number"
                min="0"
                max="366"
                defaultValue={balance.allowance}
                required
              />
            </label>
            <div className="flex gap-2 justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setView("overview")}
              >
                Cancel
              </Button>
              <Button disabled={busy}>Save allowance</Button>
            </div>
          </form>
        </Card>
      </DetailPage>
    );
  return (
    <div className="space-y-5">
      <PageGuide guide={pageGuides.Leave} />
      <Card className="space-y-4">
        <header className="items-center justify-between">
          <div>
            <h2 className="mb-1">Employee leave balance</h2>
            <p>Choose an employee and year to review leave.</p>
          </div>
          {selected?.active && selected.joined.slice(0, 4) <= year && (
            <Button disabled={busy} onClick={() => setView("approval")}>
              <Plus size={16} /> Approve leave
            </Button>
          )}
        </header>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <label className="relative">
            Search employees
            <Search
              size={16}
              aria-hidden="true"
              className="absolute left-3 bottom-3 text-slate-500"
            />
            <Input
              type="search"
              value={query}
              className="pl-9"
              placeholder="Name, ID or department"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label>
            Employee
            <NativeSelect
              className="w-full max-w-none"
              aria-label="Employee"
              value={id}
              onChange={(event) => {
                setId(event.target.value);
              }}
            >
              <option value="">Choose employee</option>
              {selected && !people.includes(selected) && (
                <option value={selected.id}>
                  {selected.name} · {selected.id}
                </option>
              )}
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name} · {person.id}
                  {person.active ? "" : " (archived)"}
                </option>
              ))}
            </NativeSelect>
          </label>
          {query && people.length === 0 && (
            <p className="mt-2">No employees match your search.</p>
          )}
          <label>
            Leave year
            <NativeSelect
              className="w-full max-w-none"
              aria-label="Leave year"
              value={year}
              onChange={(event) => {
                setYear(event.target.value);
              }}
            >
              {years.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </NativeSelect>
          </label>
        </div>
        {selected && (
          <div className="pt-4 border-t flex flex-wrap items-center justify-between gap-4">
            <div className="leave-summary">
              <div>
                <strong>{balance.allowance}</strong>
                <p>Annual allowance</p>
              </div>
              <div>
                <strong>{balance.used}</strong>
                <p>Paid days booked</p>
              </div>
              <div className="leave-remaining">
                <strong>
                  {balance.remaining}
                  <span className="leave-metric-caption"> paid days left</span>
                </strong>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {selected.active === 1 && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setView("allowance")}
                >
                  Edit allowance
                </Button>
              )}
              <Button variant="ghost" onClick={() => onProfile(id)}>
                Profile <ArrowUpRight size={15} aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </Card>
      <Card>
        <header className="mb-4 items-center justify-between">
          <h2 className="mb-0">Approved leave · {year}</h2>
          <NativeSelect
            aria-label="Approved leave scope"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
          >
            <option value="employee">Selected employee</option>
            <option value="all">All employees</option>
          </NativeSelect>
        </header>
        <LeaveHistory
          {...{ bookings, onCancel, busy }}
          people={scope === "all" ? data.people : undefined}
        />
      </Card>
    </div>
  );
}
