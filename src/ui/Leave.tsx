import { useState } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import { dateKey, type LeaveRange } from "../shared/domain";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import { LeaveApproval, type LoadLeavePreview } from "./LeaveApproval";
import { LeaveHistory } from "./LeaveHistory";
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
  const [editingAllowance, setEditingAllowance] = useState(false);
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

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)]">
        <Card>
          <h2>Employee and year</h2>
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
          <label className="mt-3">
            Employee
            <NativeSelect
              className="w-full max-w-none"
              aria-label="Employee"
              value={id}
              onChange={(event) => {
                setId(event.target.value);
                setEditingAllowance(false);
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
          <label className="mt-3">
            Leave year
            <NativeSelect
              className="w-full max-w-none"
              aria-label="Leave year"
              value={year}
              onChange={(event) => {
                setYear(event.target.value);
                setEditingAllowance(false);
              }}
            >
              {years.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </NativeSelect>
          </label>
          {selected && (
            <div className="mt-4 pt-4 border-t space-y-3">
              <div className="rounded-lg bg-teal-50 dark:bg-teal-950 px-4 py-3">
                <strong className="text-base">
                  {balance.remaining} paid days left
                </strong>
                <p className="mt-1">
                  {balance.used} booked of {balance.allowance} days
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {selected.active === 1 && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    aria-expanded={editingAllowance}
                    onClick={() => setEditingAllowance(!editingAllowance)}
                  >
                    {editingAllowance ? "Close allowance" : "Edit allowance"}
                  </Button>
                )}
                <Button variant="ghost" onClick={() => onProfile(id)}>
                  Profile <ArrowUpRight size={15} aria-hidden="true" />
                </Button>
              </div>
              {editingAllowance && (
                <form
                  className="stack"
                  key={id + year + balance.allowance}
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const amount = Number(
                      new FormData(event.currentTarget).get("amount"),
                    );
                    if (await onAllowance({ id, year, amount }))
                      setEditingAllowance(false);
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
                  <Button disabled={busy} variant="outline">
                    Save allowance
                  </Button>
                </form>
              )}
            </div>
          )}
        </Card>
        {selected?.active && selected.joined.slice(0, 4) <= year ? (
          <LeaveApproval
            key={id + year}
            employee={selected}
            year={year}
            revision={data}
            {...{ busy, loadPreview, onExpired, onApprove }}
          />
        ) : (
          <Card>
            <h2>Approve leave</h2>
            <p>
              {selected
                ? selected.active
                  ? "The employee starts after this leave year."
                  : "This employee is archived. Their approved leave is available below."
                : "Choose an employee to check dates and available leave."}
            </p>
          </Card>
        )}
      </div>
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
