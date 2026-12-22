import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import {
  personalFields,
  personalPatchSchema,
  type PersonalField,
  type PersonalPatch,
  type PersonalSummary,
} from "../shared/personal";
import { Button, Card, Input } from "./components/ui";
import { DetailPage } from "./components/PageLayout";

const fields = Object.keys(personalFields) as PersonalField[];
export type PersonalAPI = {
  load: (id: string) => Promise<PersonalSummary>;
  save: (id: string, patch: PersonalPatch) => Promise<PersonalSummary>;
};
export function PersonalDetails({
  id,
  api,
  onExpired,
  onSaved,
  onBack,
}: {
  id: string;
  api: PersonalAPI;
  onExpired: () => void;
  onSaved: () => void;
  onBack?: () => void;
}) {
  const [summary, setSummary] = useState<PersonalSummary>();
  const [editing, setEditing] = useState(false);
  const [patch, setPatch] = useState<PersonalPatch>({});
  const [clearing, setClearing] = useState<PersonalField[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  function reportError(problem: unknown) {
    const message =
      problem instanceof Error
        ? problem.message
        : "Unable to access personal details.";
    if (message === "Sign in again") onExpired();
    else setError(message);
  }
  useEffect(() => {
    let active = true;
    setError("");
    api.load(id).then(
      (value) => {
        if (active) setSummary(value);
      },
      (problem: unknown) => {
        if (active) reportError(problem);
      },
    );
    return () => {
      active = false;
    };
  }, [id, api, attempt, onExpired]);
  function cancel() {
    setPatch({});
    setClearing([]);
    setEditing(false);
    setError("");
  }
  async function save() {
    const changes = {
      ...patch,
      ...Object.fromEntries(clearing.map((field) => [field, ""])),
    };
    const parsed = personalPatchSchema.safeParse(changes);
    if (!parsed.success) {
      const field = parsed.error.issues[0].path[0] as PersonalField;
      setError(
        "Check the format of " +
          (personalFields[field] ?? "the entered details") +
          ".",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      setSummary(await api.save(id, parsed.data));
      cancel();
      onSaved();
    } catch (problem) {
      reportError(problem);
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <Card className="space-y-4">
      {!editing && (
        <header className="items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2">
              <ShieldCheck size={18} /> Personal and bank details
            </h2>
            <p>
              Stored securely on this computer. Identification and account
              numbers are masked.
            </p>
          </div>
          {summary && !editing && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              Edit details
            </Button>
          )}
        </header>
      )}
      {error && (
        <p className="text-red-600" role="alert">
          {error}
        </p>
      )}
      {!summary ? (
        error ? (
          <Button variant="outline" onClick={() => retry(attempt + 1)}>
            Retry
          </Button>
        ) : (
          <p role="status">Loading personal details…</p>
        )
      ) : editing ? (
        <form
          className="block space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <p className="text-sm">
            Enter a replacement value or leave the field empty to keep the saved
            value. Select Clear to remove a saved value.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {fields.map((field) => (
              <div key={field}>
                <label>
                  {personalFields[field]}
                  <Input
                    disabled={busy || clearing.includes(field)}
                    autoComplete="off"
                    type={
                      ["aadhaar", "pan", "bankAccount"].includes(field)
                        ? "password"
                        : "text"
                    }
                    inputMode={
                      ["aadhaar", "bankAccount"].includes(field)
                        ? "numeric"
                        : "text"
                    }
                    value={patch[field] ?? ""}
                    placeholder={summary[field] || "Enter value"}
                    maxLength={
                      field === "aadhaar"
                        ? 12
                        : field === "pan"
                          ? 10
                          : field === "ifsc"
                            ? 11
                            : field === "bankAccount"
                              ? 34
                              : 100
                    }
                    onChange={(event) => {
                      let value = event.target.value;
                      if (field === "pan" || field === "ifsc")
                        value = value.toUpperCase();
                      setPatch((prior) => ({
                        ...prior,
                        [field]: value || undefined,
                      }));
                    }}
                  />
                </label>
                {summary[field] && (
                  <label className="flex items-center gap-2 text-xs mt-1">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={clearing.includes(field)}
                      onChange={(event) =>
                        setClearing((prior) =>
                          event.target.checked
                            ? [...prior, field]
                            : prior.filter((item) => item !== field),
                        )
                      }
                    />{" "}
                    Clear saved value
                  </label>
                )}
              </div>
            ))}
          </div>
          {patch.aadhaar?.length === 12 && !clearing.includes("aadhaar") && (
            <div className="rounded-lg border p-3 space-y-2">
              <p>
                Prefer the last four digits as an identification reference.
                Record the lawful purpose and consent before saving a complete
                number.
              </p>
              <label>
                Purpose for storing Aadhaar
                <Input
                  required
                  maxLength={160}
                  value={patch.aadhaarPurpose ?? ""}
                  onChange={(event) =>
                    setPatch({ ...patch, aadhaarPurpose: event.target.value })
                  }
                />
              </label>
              <label className="flex items-center gap-2">
                <input
                  required
                  type="checkbox"
                  checked={!!patch.aadhaarConsent}
                  onChange={(event) =>
                    setPatch({ ...patch, aadhaarConsent: event.target.checked })
                  }
                />{" "}
                Employee has given informed consent
              </label>
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={cancel}
            >
              Cancel
            </Button>
            <Button disabled={busy} type="submit">
              {busy ? "Saving…" : "Save details"}
            </Button>
          </div>
        </form>
      ) : (
        <dl className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {fields.map((field) => (
            <div key={field}>
              <dt className="text-xs text-slate-500">
                {personalFields[field]}
              </dt>
              <dd className="mt-1 break-words font-medium">
                {summary[field] || "Not provided"}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
  return editing ? (
    <DetailPage
      title="Edit personal and bank details"
      context={id}
      guide={{
        description:
          "Update the protected identification and bank information for this employee.",
        actions: [
          "Replace a saved value or leave the field empty to keep it",
          "Select Clear to remove stored values",
          "Save identification and banking details securely",
        ],
      }}
      backLabel="Back to personal details"
      onBack={cancel}
      busy={busy}
    >
      {content}
    </DetailPage>
  ) : onBack ? (
    <DetailPage
      title="Personal details"
      context={id}
      guide={{
        description: "View protected personal and bank information.",
        actions: [
          "Review masked identification and account numbers",
          "Open the editor to securely update or clear saved details",
        ],
      }}
      backLabel="Back to employee profile"
      onBack={onBack}
      busy={busy}
    >
      {content}
    </DetailPage>
  ) : (
    content
  );
}
