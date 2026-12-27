"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./accept-invite-button.module.css";

export function AcceptInviteButton({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAccept = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/invites/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !data?.ok) {
        setError(
          data?.error ||
            "We could not accept this invite right now. Please try again.",
        );
        setBusy(false);
        return;
      }
      router.push("/app/family?joined=1");
      router.refresh();
    } catch {
      setError(
        "We could not reach the server. Check your connection and try again.",
      );
      setBusy(false);
    }
  };

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={handleAccept}
        disabled={busy}
      >
        {busy ? "Joining family workspace..." : "Join family workspace"}
      </button>
      {error ? (
        <p className="error-text" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
