import { useEffect, useRef, useState } from "react";
import { Copy, Sparkles } from "lucide-react";
import { dateKey } from "../shared/domain";
import type { AssistResult, ReminderIssue } from "../shared/monthReview";
import { Person, pretty } from "./Attendance";
import { Button } from "./components/ui";

export type MessageRecipient = {
  id: string;
  name: string;
  department: string;
  phone?: string;
};
export type Reminder = { id: string; day: string; issue: ReminderIssue };

export function MessageDraft({
  person,
  reminder,
  generate,
  copy,
  onExpired,
}: {
  person: MessageRecipient;
  reminder?: Reminder;
  generate: (reminder: Reminder) => Promise<AssistResult<string>>;
  copy: (text: string) => Promise<unknown>;
  onExpired: () => void;
}) {
  const [message, setMessage] = useState(() => {
    const greeting = "Hello " + person.name + ", ";
    if (!reminder)
      return (
        greeting + "please check your attendance for " + pretty(dateKey()) + "."
      );
    const issue = reminder.issue === "checkOut" ? "check-out" : "lunch return";
    return (
      greeting +
      "Clockdesk shows a missing " +
      issue +
      " for " +
      pretty(reminder.day) +
      ". Could you confirm the time so we can check the record?"
    );
  });
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function showError(error: unknown) {
    if (!mounted.current) return;
    const text =
      error instanceof Error ? error.message : "Couldn't prepare the draft.";
    if (text === "Sign in again") onExpired();
    else setFeedback(text);
  }

  async function generateMessage() {
    if (!reminder) return;
    setWorking(true);
    setFeedback("");
    try {
      const draft = await generate(reminder);
      if (!mounted.current) return;
      setMessage(draft.value);
      setFeedback(
        draft.source === "local-ai"
          ? "Local AI draft. Review the wording before sharing."
          : "Standard draft. You can edit it before sharing.",
      );
    } catch (error) {
      showError(error);
    } finally {
      if (mounted.current) setWorking(false);
    }
  }

  return (
    <>
      <Person x={person} />
      {reminder && (
        <div className="flex flex-wrap gap-2 items-center">
          <Button
            type="button"
            variant="outline"
            disabled={working}
            onClick={() => void generateMessage()}
          >
            <Sparkles size={16} aria-hidden="true" />{" "}
            {working ? "Drafting…" : "Draft with local AI"}
          </Button>
          <p className="text-xs">{pretty(reminder.day)}</p>
        </div>
      )}
      <label>
        Message
        <textarea
          name="message"
          maxLength={500}
          required
          rows={4}
          className="border rounded-lg bg-transparent p-3 text-sm"
          value={message}
          readOnly={working}
          onChange={(event) => setMessage(event.target.value)}
        />
      </label>
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
        disabled={working || !message.trim()}
        onClick={async () => {
          try {
            await copy(message.trim());
            if (mounted.current) setFeedback("Draft copied");
          } catch (error) {
            showError(error);
          }
        }}
      >
        <Copy size={16} aria-hidden="true" /> Copy draft
      </Button>
      {feedback && <p aria-live="polite">{feedback}</p>}
      <p>
        {person.phone
          ? "Open WhatsApp to review and send this draft."
          : "Save a WhatsApp number in Employees to open a chat. You can copy the draft now."}
      </p>
    </>
  );
}
