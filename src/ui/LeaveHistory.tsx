import { pretty } from "./Attendance";
import { Button } from "./components/ui";
import type { Employee, LeaveBooking } from "./employeeData";

export function LeaveHistory({
  bookings,
  people,
  onCancel,
  busy,
}: {
  bookings: LeaveBooking[];
  people?: Employee[];
  onCancel: (booking: LeaveBooking) => void;
  busy: boolean;
}) {
  if (!bookings.length) return <p>No approved leave for this selection.</p>;
  const names = new Map(people?.map((person) => [person.id, person.name]));
  return (
    <div className="overflow-x-auto max-h-96">
      <table className="w-full" aria-label="Approved leave">
        <thead className="sticky top-0">
          <tr>
            {people && <th scope="col">Employee</th>}
            <th scope="col">Date</th>
            <th scope="col">Type</th>
            <th scope="col">Reason</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {bookings.map((booking) => (
            <tr key={booking.id + booking.day}>
              {people && (
                <td>
                  {names.get(booking.id) ?? booking.id}
                  {names.has(booking.id) && <p>{booking.id}</p>}
                </td>
              )}
              <td>{pretty(booking.day)}</td>
              <td>
                <span className="pill">{booking.kind}</span>
              </td>
              <td className="whitespace-normal break-words min-w-32">
                {booking.reason}
              </td>
              <td>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => onCancel(booking)}
                >
                  Cancel leave
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
