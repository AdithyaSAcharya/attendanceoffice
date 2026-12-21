import { useEffect, useRef, useState } from "react";
import { Camera, Trash2, X } from "lucide-react";
import {
  bloodGroups,
  type VirtualId,
  type VirtualIdFields,
} from "../shared/virtualId";
import { Button, Input, NativeSelect } from "./components/ui";
import { VirtualIdCard } from "./VirtualIdCard";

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
  const dialog = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState(card);
  const [designation, setDesignation] = useState(card.designation);
  const [bloodGroup, setBloodGroup] = useState(card.bloodGroup);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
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
    <dialog
      ref={dialog}
      aria-labelledby="virtual-id-editor-title"
      className="m-auto w-[92vw] max-w-3xl max-h-[90vh] rounded-xl border bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50 dark:bg-slate-900 dark:text-slate-100"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="flex max-h-[90vh] flex-col">
        <header className="shrink-0 items-center justify-between border-b px-5 py-4">
          <div>
            <h2 id="virtual-id-editor-title" className="mb-1">
              Edit virtual ID
            </h2>
            <p>
              {card.name} · {card.id}
            </p>
          </div>
          <Button
            variant="ghost"
            aria-label="Close virtual ID editor"
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </Button>
        </header>
        <form
          className="flex min-h-0 flex-col flex-nowrap items-stretch gap-0"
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
            className="min-h-0 flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-5 p-5"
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
      </div>
    </dialog>
  );
}
