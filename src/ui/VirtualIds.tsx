import { useEffect, useState } from "react";
import { Pencil, Search } from "lucide-react";
import type { VirtualId } from "../shared/virtualId";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import { VirtualIdCard } from "./VirtualIdCard";
import { VirtualIdEditor, type VirtualIdAPI } from "./VirtualIdEditor";
import { DetailPage, PageGuide, pageGuides } from "./components/PageLayout";

export function VirtualIds({
  id,
  api,
  onExpired,
  onSaved,
  revision,
  onBack,
}: {
  id?: string;
  api: VirtualIdAPI;
  onExpired: () => void;
  onSaved: () => Promise<boolean>;
  revision: unknown;
  onBack?: () => void;
}) {
  const [cards, setCards] = useState<VirtualId[]>();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("active");
  const [editing, setEditing] = useState<VirtualId>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    api.load(id).then(
      (value) => {
        if (active) setCards(value);
      },
      (problem: unknown) => {
        if (!active) return;
        const message =
          problem instanceof Error
            ? problem.message
            : "Unable to load virtual IDs.";
        if (message === "Sign in again") onExpired();
        else setError(message);
      },
    );
    return () => {
      active = false;
    };
  }, [id, api, onExpired, revision, attempt]);
  async function update(card: VirtualId) {
    setCards((previous) =>
      previous?.map((item) => (item.id === card.id ? card : item)),
    );
    await onSaved();
  }
  const visible = cards?.filter(
    (card) =>
      (id ||
        scope === "all" ||
        (scope === "active" ? !!card.active : !card.active)) &&
      [card.name, card.id, card.department, card.designation]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (editing) {
    return (
      <VirtualIdEditor
        key={editing.id}
        card={editing}
        api={api}
        onUpdate={update}
        onClose={() => setEditing(undefined)}
        onExpired={onExpired}
      />
    );
  }
  const content = (
    <div className="space-y-4">
      {!id && <PageGuide guide={pageGuides["Virtual IDs"]} />}
      {!id && (
        <Card className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="mb-1">Employee identification</h2>
            <p>
              {visible?.length ?? 0} employee{" "}
              {visible?.length === 1 ? "card" : "cards"}
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label>
              Find an employee
              <div className="relative">
                <Search
                  size={15}
                  className="absolute left-3 top-3 text-slate-500"
                />
                <Input
                  aria-label="Search virtual IDs"
                  className="pl-9"
                  placeholder="Name, employee ID or department"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
            </label>
            <label>
              Employees
              <NativeSelect
                aria-label="Virtual ID status"
                value={scope}
                onChange={(event) => setScope(event.target.value)}
              >
                <option value="active">Active</option>
                <option value="archived">Archived</option>
                <option value="all">All employees</option>
              </NativeSelect>
            </label>
          </div>
        </Card>
      )}
      {error && (
        <Card role="alert" className="space-y-3">
          <p className="text-red-600">{error}</p>
          <Button variant="outline" onClick={() => retry(attempt + 1)}>
            Retry
          </Button>
        </Card>
      )}
      {!cards ? (
        !error && (
          <Card>
            <p role="status">Loading virtual IDs…</p>
          </Card>
        )
      ) : !visible?.length ? (
        <Card>
          <p>No matching employees.</p>
        </Card>
      ) : (
        <div
          className={
            id
              ? "max-w-lg"
              : "grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-4"
          }
        >
          {visible.map((card) => (
            <div key={card.id} className="space-y-2">
              <VirtualIdCard card={card} />
              <div className="flex justify-end px-1">
                <Button
                  variant="outline"
                  aria-label={"Edit virtual ID for " + card.name}
                  onClick={() => setEditing(card)}
                >
                  <Pencil size={15} /> Edit ID card
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
  return onBack ? (
    <DetailPage
      title="Virtual employee ID"
      context={id}
      guide={{
        description:
          "Review the digital identification card for this employee.",
        actions: [
          "See name, ID, designation and blood group",
          "Open the editor to upload or replace the employee photo",
        ],
      }}
      backLabel="Back to employee profile"
      onBack={onBack}
    >
      {content}
    </DetailPage>
  ) : (
    content
  );
}
