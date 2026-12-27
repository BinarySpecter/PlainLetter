"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./share-panel.module.css";

export interface ShareLinkItem {
  id: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  active: boolean;
}

export interface SharePanelDeadline {
  id: string;
  title: string;
  date: string;
  done: boolean;
}

interface SharePanelProps {
  letterId: string;
  deadlines: SharePanelDeadline[];
}

function formatDate(value: string | null): string {
  if (!value) return "No expiry";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatDeadlineDate(value: string): string {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function statusLabel(link: ShareLinkItem): string {
  if (link.revokedAt) return "Revoked";
  if (!link.active) return "Expired";
  return "Active";
}

export function SharePanel({ letterId, deadlines }: SharePanelProps) {
  const [links, setLinks] = useState<ShareLinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [newestUrl, setNewestUrl] = useState<string | null>(null);
  const [newestLinkId, setNewestLinkId] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let ignore = false;
    const load = async () => {
      try {
        const response = await fetch(`/api/letters/${letterId}/share`, {
          cache: "no-store",
        });
        const data = (await response.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          shareLinks?: ShareLinkItem[];
        } | null;
        if (ignore) return;
        if (!response.ok || !data?.ok || !Array.isArray(data.shareLinks)) {
          setLoadError(
            data?.error || "We could not load share links right now.",
          );
          return;
        }
        setLinks(data.shareLinks);
      } catch {
        if (!ignore) {
          setLoadError("We could not load share links right now.");
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, [letterId]);

  const handleCreate = async () => {
    if (creating) return;
    setCreating(true);
    setActionError(null);
    setCopyState("idle");
    try {
      const response = await fetch(`/api/letters/${letterId}/share`, {
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        url?: string;
        shareLink?: {
          id: string;
          createdAt: string;
          expiresAt: string | null;
        };
      } | null;
      if (!response.ok || !data?.ok || !data.url || !data.shareLink) {
        setActionError(
          data?.error ||
            "We could not create a share link right now. Please try again.",
        );
        return;
      }
      const created: ShareLinkItem = {
        id: data.shareLink.id,
        createdAt: data.shareLink.createdAt,
        expiresAt: data.shareLink.expiresAt,
        revokedAt: null,
        active: true,
      };
      setLinks((current) => [
        created,
        ...current.filter((item) => item.id !== created.id),
      ]);
      setNewestUrl(data.url);
      setNewestLinkId(created.id);
    } catch {
      setActionError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!newestUrl) return;
    try {
      await navigator.clipboard.writeText(newestUrl);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
      urlInputRef.current?.focus();
      urlInputRef.current?.select();
    }
  };

  const handleRevoke = async (link: ShareLinkItem) => {
    if (revokingId) return;
    const confirmed = window.confirm(
      "Revoke this share link? Anyone with the link will lose access.",
    );
    if (!confirmed) return;
    setRevokingId(link.id);
    setActionError(null);
    try {
      const response = await fetch(`/api/share-links/${link.id}/revoke`, {
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !data?.ok) {
        setActionError(
          data?.error || "We could not revoke this link. Please try again.",
        );
        return;
      }
      setLinks((current) =>
        current.map((item) =>
          item.id === link.id
            ? {
                ...item,
                revokedAt: new Date().toISOString(),
                active: false,
              }
            : item,
        ),
      );
      if (newestLinkId === link.id) {
        setNewestUrl(null);
        setNewestLinkId(null);
      }
    } catch {
      setActionError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <section className={`card ${styles.panel}`} aria-labelledby="share-title">
      <div className={styles.head}>
        <h2 id="share-title" className={styles.title}>
          Share this summary
        </h2>
        <p className={styles.intro}>
          Create a link so someone you trust can read this summary without
          signing in. You can revoke a link at any time.
        </p>
      </div>

      <div className={styles.createRow}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleCreate}
          disabled={creating}
        >
          {creating ? "Creating link..." : "Create share link"}
        </button>
        <p className={styles.note}>
          Anyone with this link can view this summary. It expires in 30 days.
          Revoke it anytime.
        </p>
      </div>

      {newestUrl ? (
        <div className={styles.newLink}>
          <label className="label" htmlFor="new-share-url">
            New share link
          </label>
          <div className={styles.copyRow}>
            <input
              ref={urlInputRef}
              id="new-share-url"
              className={`input ${styles.urlInput}`}
              type="text"
              readOnly
              value={newestUrl}
              onFocus={(event) => event.currentTarget.select()}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopy}
            >
              {copyState === "copied" ? "Copied" : "Copy link"}
            </button>
          </div>
          <p className={styles.copyStatus} aria-live="polite">
            {copyState === "copied"
              ? "Link copied to your clipboard."
              : copyState === "failed"
                ? "Could not copy automatically. Select the link and copy it."
                : "This link is shown once here. Copy it before you leave the page."}
          </p>
        </div>
      ) : null}

      {actionError ? (
        <p className="error-text" role="alert">
          {actionError}
        </p>
      ) : null}

      <div className={styles.linksBlock}>
        <h3 className={styles.subTitle}>Share links for this letter</h3>
        {loading ? (
          <p className={styles.hint}>Loading share links...</p>
        ) : loadError ? (
          <p className="error-text" role="alert">
            {loadError}
          </p>
        ) : links.length === 0 ? (
          <p className={styles.hint}>No share links yet.</p>
        ) : (
          <ul className={styles.linkList}>
            {links.map((link) => (
              <li key={link.id} className={styles.linkItem}>
                <div className={styles.linkMeta}>
                  <span
                    className={`badge ${
                      link.active ? styles.activeBadge : styles.inactiveBadge
                    }`}
                  >
                    {statusLabel(link)}
                  </span>
                  <span className={styles.linkDate}>
                    Created {formatDate(link.createdAt)}
                  </span>
                  <span className={styles.linkDate}>
                    {link.revokedAt
                      ? `Revoked ${formatDate(link.revokedAt)}`
                      : `Expires ${formatDate(link.expiresAt)}`}
                  </span>
                </div>
                {link.active ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleRevoke(link)}
                    disabled={revokingId === link.id}
                  >
                    {revokingId === link.id ? "Revoking..." : "Revoke link"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {deadlines.length > 0 ? (
        <div className={styles.calendarBlock}>
          <h3 className={styles.subTitle}>Deadlines and calendar</h3>
          <p className={styles.hint}>
            Add any deadline from this letter to your calendar app as an .ics
            file.
          </p>
          <ul className={styles.calendarList}>
            {deadlines.map((deadline) => (
              <li key={deadline.id} className={styles.calendarItem}>
                <span className={styles.calendarText}>
                  {deadline.title} ({formatDeadlineDate(deadline.date)})
                  {deadline.done ? " (done)" : ""}
                </span>
                <a
                  className={styles.calendarLink}
                  href={`/api/deadlines/${deadline.id}/ics`}
                >
                  Add to calendar
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
