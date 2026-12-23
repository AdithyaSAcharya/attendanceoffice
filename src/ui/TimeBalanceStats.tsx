import { Card } from "./components/ui";

type TimeRow = {
  date: string;
  overtime: number;
  undertime: number;
  late: number;
  early: number;
};

const formatTime = (minutes: number) =>
  Math.floor(minutes / 60) + "h " + String(minutes % 60).padStart(2, "0") + "m";

export function TimeBalanceStats({ rows }: { rows: TimeRow[] }) {
  const totals = { overtime: 0, undertime: 0, late: 0, early: 0 };
  const daily = new Map<string, { overtime: number; undertime: number }>();
  for (const row of rows) {
    totals.overtime += row.overtime || 0;
    totals.undertime += row.undertime || 0;
    totals.late += row.late || 0;
    totals.early += row.early || 0;
    const value = daily.get(row.date) ?? { overtime: 0, undertime: 0 };
    value.overtime += row.overtime || 0;
    value.undertime += row.undertime || 0;
    daily.set(row.date, value);
  }
  const dates = [...daily].sort(([a], [b]) => a.localeCompare(b));
  const maximum = Math.max(
    1,
    ...dates.flatMap(([, value]) => [value.overtime, value.undertime]),
  );
  const chartWidth = 680;
  const groupWidth = chartWidth / Math.max(1, dates.length);
  const barWidth = Math.min(22, groupWidth * 0.34);
  return (
    <Card className="space-y-4">
      <header className="items-center justify-between">
        <div>
          <h2 className="mb-1">Overtime &amp; undertime</h2>
          <p>Compare completed work against the assigned shift.</p>
        </div>
      </header>
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {(
          [
            ["Overtime", totals.overtime, "text-teal-700"],
            ["Undertime", totals.undertime, "text-amber-700"],
            ["Late arrival", totals.late, ""],
            ["Early leave", totals.early, ""],
          ] as const
        ).map(([label, value, tone]) => (
          <div className="border rounded-lg p-3" key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className={"text-xl font-medium mt-1 tabular-nums " + tone}>
              {formatTime(value)}
            </dd>
          </div>
        ))}
      </dl>
      {dates.length > 1 && (
        <figure className="border rounded-lg p-3">
          <figcaption className="flex gap-4 text-xs mb-3">
            <span className="flex gap-1.5 items-center">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#27a644]" />
              Overtime
            </span>
            <span className="flex gap-1.5 items-center">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#e4b66a]" />
              Undertime
            </span>
          </figcaption>
          <svg
            viewBox="0 0 700 140"
            role="img"
            aria-label="Daily overtime and undertime comparison"
            className="w-full max-h-48"
          >
            <line
              x1="10"
              x2="690"
              y1="112"
              y2="112"
              stroke="currentColor"
              opacity=".18"
            />
            {dates.map(([date, value], index) => {
              const x = 10 + index * groupWidth + groupWidth / 2;
              const overtimeHeight = (value.overtime / maximum) * 100;
              const undertimeHeight = (value.undertime / maximum) * 100;
              return (
                <g key={date}>
                  <title>
                    {date}: overtime {formatTime(value.overtime)}, undertime{" "}
                    {formatTime(value.undertime)}
                  </title>
                  <rect
                    x={x - barWidth - 1}
                    y={112 - overtimeHeight}
                    width={barWidth}
                    height={overtimeHeight}
                    rx="2"
                    fill="#27a644"
                  />
                  <rect
                    x={x + 1}
                    y={112 - undertimeHeight}
                    width={barWidth}
                    height={undertimeHeight}
                    rx="2"
                    fill="#e4b66a"
                  />
                  {(dates.length <= 10 ||
                    index % 5 === 0 ||
                    index === dates.length - 1) && (
                    <text
                      x={x}
                      y="132"
                      textAnchor="middle"
                      fontSize="10"
                      fill="currentColor"
                      opacity=".65"
                    >
                      {date.slice(-2)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </figure>
      )}
      <p className="text-xs">
        Overtime is worked time after shift end or on a day off. Undertime is
        the shortfall from scheduled shift duration less the allowed breaks, for
        completed working shifts. Leave and absences are tracked separately.
      </p>
    </Card>
  );
}
