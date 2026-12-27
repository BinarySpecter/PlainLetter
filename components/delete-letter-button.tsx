"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./delete-letter-button.module.css";

interface DeleteLetterButtonProps {
  letterId: string;
  redirectTo?: string;
  label?: string;
}

export function DeleteLetterButton({
  letterId,
  redirectTo = "/app",
  label = "Delete this letter",
}: DeleteLetterButtonProps) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    if (deleting) return;
    const confirmed = window.confirm(
      "Delete this letter and its summary? This cannot be undone.",
    );
    if (!confirmed) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch(`/api/letters/${letterId}`, {
        method: "DELETE",
      });
      let data: { ok?: boolean; error?: string } | null = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || "Could not delete this letter. Please try again.");
      }
      router.push(redirectTo);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not delete this letter. Please try again.",
      );
      setDeleting(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={handleDelete}
        disabled={deleting}
      >
        {deleting ? "Deleting..." : label}
      </button>
      {error ? (
        <span className={styles.error} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
