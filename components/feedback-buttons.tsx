"use client";

import { useState } from "react";
import styles from "./feedback-buttons.module.css";

type Feedback = "yes" | "no" | "sort_of";

interface FeedbackButtonsProps {
  summaryId: string;
  initialFeedback?: Feedback | null;
}

const OPTIONS: Array<{ value: Feedback; label: string }> = [
  { value: "yes", label: "Yes" },
  { value: "sort_of", label: "Sort of" },
  { value: "no", label: "No" },
];

export function FeedbackButtons({
  summaryId,
  initialFeedback = null,
}: FeedbackButtonsProps) {
  const [feedback, setFeedback] = useState<Feedback | null>(initialFeedback);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const save = async (value: Feedback) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch(`/api/summaries/${summaryId}/feedback`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ feedback: value }),
      });
      let data: { ok?: boolean; error?: string; feedback?: Feedback } | null = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || "Could not save your feedback. Please try again.");
      }
      setFeedback(data.feedback || value);
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not save your feedback. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <p className={styles.question}>Was this summary useful?</p>
      <div className={styles.options} role="group" aria-label="Summary feedback">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`btn btn-secondary btn-sm ${styles.option} ${
              feedback === option.value ? styles.selected : ""
            }`}
            aria-pressed={feedback === option.value}
            disabled={saving}
            onClick={() => save(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <span className={styles.status} aria-live="polite">
        {error ? (
          <span className={styles.error} role="alert">
            {error}
          </span>
        ) : saved ? (
          "Thank you. Your feedback was saved."
        ) : (
          ""
        )}
      </span>
    </div>
  );
}
