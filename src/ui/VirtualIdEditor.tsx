import { useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import {
  bloodGroups,
  type VirtualId,
  type VirtualIdFields,
} from "../shared/virtualId";
import { Button, Card, Input, NativeSelect } from "./components/ui";
import { VirtualIdCard } from "./VirtualIdCard";
import { DetailPage } from "./components/PageLayout";

export type VirtualIdAPI = {
  load: (id?: string) => Promise<VirtualId[]>;
  save: (id: string, fields: VirtualIdFields) => Promise<VirtualId>;
  photo: (id: string) => Promise<VirtualId | null>;
  removePhoto: (id: string) => Promise<VirtualId>;
};

export function VirtualIdEditor({
  card,
  api,
  onUpdate,
  onClose,
  onExpired,
}: {
  card: VirtualId;
  api: VirtualIdAPI;
  onUpdate: (card: VirtualId) => Promise<void>;
  onClose: () => void;
  onExpired: () => void;
}) {
  const [current, setCurrent] = useState(card);
  const [designation, setDesignation] = useState(card.designation);
  const [bloodGroup, setBloodGroup] = useState(card.bloodGroup);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  async function perform(
    operation: () => Promise<VirtualId | null>,
    message: string,
    close = false,
  ) {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const updated = await operation();
      if (!updated) return;
      setCurrent(updated);
      await onUpdate(updated);
      if (close) onClose();
      else setFeedback(message);
    } catch (problem) {
      const description =
        problem instanceof Error
          ? problem.message
          : "Unable to update the virtual ID.";
      if (description === "Sign in again") onExpired();
      else setError(description);
    } finally {
      setBusy(false);
    }
  }
  return (
    <DetailPage
      title="Edit virtual ID"
      context={card.name + " · " + card.id}
      guide={{
        description:
          "Manage the visible information on this employee's ID card.",
        actions: [
          "Upload, replace or remove the employee photo",
          "Update the designation and blood group",
          "Preview the card before saving details",
        ],
      }}
      backLabel="Back to virtual IDs"
      onBack={onClose}
      busy={busy}
      wide
    >
      <Card className="p-0">
        <form
          className="block"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy)
              void perform(
                () => api.save(card.id, { designation, bloodGroup }),
                "Details saved.",
                true,
              );
          }}
        >
          <fieldset
            disabled={busy}
            className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6"
          >
            <div className="space-y-4">
              <VirtualIdCard card={{ ...current, designation, bloodGroup }} />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  type="button"
                  onClick={() =>
                    void perform(() => api.photo(card.id), "Photo updated.")
                  }
                >
                  <Camera size={16} />{" "}
                  {current.photo ? "Change photo" : "Upload photo"}
                </Button>
                {current.photo && (
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() =>
                      void perform(
                        () => api.removePhoto(card.id),
                        "Photo removed.",
                      )
                    }
                  >
                    <Trash2 size={15} /> Remove photo
                  </Button>
                )}
              </div>
              <p className="text-xs">
                JPG or PNG, up to 8 MB. The uploaded photo is saved immediately.
              </p>
            </div>
            <div className="space-y-4">
              <label>
                Designation
                <Input
                  value={designation}
                  maxLength={80}
                  placeholder="e.g. Office Administrator"
                  onChange={(event) => setDesignation(event.target.value)}
                />
              </label>
              <label>
                Blood group
                <NativeSelect
                  className="w-full max-w-full"
                  aria-label="Blood group"
                  value={bloodGroup}
                  onChange={(event) =>
                    setBloodGroup(
                      event.target.value as VirtualIdFields["bloodGroup"],
                    )
                  }
                >
                  {bloodGroups.map((group) => (
                    <option key={group} value={group}>
                      {group || "Not provided"}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <p className="text-xs">
                Name, employee ID, contact and department come from the employee
                profile.
              </p>
            </div>
          </fieldset>
          <footer className="shrink-0 border-t px-5 py-4 space-y-2">
            {error && (
              <p role="alert" className="text-red-600">
                {error}
              </p>
            )}
            {feedback && (
              <p role="status" className="text-teal-700 dark:text-teal-300">
                {feedback}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Working…" : "Save ID details"}
              </Button>
            </div>
          </footer>
        </form>
      </Card>
    </DetailPage>
  );
}
