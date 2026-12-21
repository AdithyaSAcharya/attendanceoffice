import { BadgeCheck, IdCard } from "lucide-react";
import type { VirtualId } from "../shared/virtualId";
import { pretty } from "./Attendance";

export function VirtualIdCard({ card }: { card: VirtualId }) {
  const initials = card.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
  return (
    <article
      aria-label={"Virtual ID for " + card.name}
      className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm dark:bg-slate-900 flex flex-col"
    >
      <div className="flex items-center justify-between gap-3 bg-[#102e30] text-white px-4 py-3">
        <div className="flex items-center gap-2 font-semibold">
          <IdCard size={19} /> Clockdesk{" "}
          <span className="font-normal text-teal-100/80">· Employee ID</span>
        </div>
        <span
          className={
            "inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs " +
            (card.active
              ? "bg-teal-100/15 text-teal-100"
              : "bg-white/10 text-slate-200")
          }
        >
          {card.active ? (
            <>
              <BadgeCheck size={13} /> Active
            </>
          ) : (
            "Archived"
          )}
        </span>
      </div>
      <div className="flex items-center gap-4 p-4 min-h-[128px]">
        {card.photo ? (
          <img
            alt={card.name + " photo"}
            src={"data:image/jpeg;base64," + card.photo}
            className="h-24 w-24 rounded-lg object-cover border shrink-0"
          />
        ) : (
          <div
            aria-label="Photo missing"
            className="h-24 w-24 rounded-lg bg-teal-50 text-teal-800 flex items-center justify-center text-2xl font-semibold border shrink-0 dark:bg-teal-950 dark:text-teal-300"
          >
            {initials || "—"}
          </div>
        )}
        <div className="min-w-0">
          <h3 className="text-xl font-semibold leading-tight break-words">
            {card.name}
          </h3>
          <p className="mt-1 text-sm break-words">
            {card.designation || card.department}
          </p>
          <div className="mt-3 text-xs text-slate-500">Employee ID</div>
          <div className="tracking-wide font-semibold text-teal-700 dark:text-teal-300 break-all">
            {card.id}
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-3 border-t p-4">
        <div>
          <dt className="text-xs text-slate-500">Department</dt>
          <dd className="font-medium mt-1 break-words">
            {card.department || "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Blood group</dt>
          <dd className="font-semibold mt-1">
            {card.bloodGroup || "Not provided"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Joined</dt>
          <dd className="font-medium mt-1">{pretty(card.joined)}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Shift</dt>
          <dd className="font-medium mt-1 break-words">{card.shift || "—"}</dd>
        </div>
        {card.phone && (
          <div className="col-span-2">
            <dt className="text-xs text-slate-500">Contact</dt>
            <dd className="font-medium mt-1">+{card.phone}</dd>
          </div>
        )}
      </dl>
      <div className="h-1.5 mt-auto bg-teal-600" />
    </article>
  );
}
