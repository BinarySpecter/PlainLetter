"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { DISCLAIMER } from "@/lib/options";
import styles from "./deadline-manager.module.css";

export interface DeadlineItem {
  id: string;
  letterId: string;
  title: string;
  date: string;
  timeText: string | null;
  done: boolean;
  remindersSent: {
    threeDay?: boolean;
    oneDay?: boolean;
    due?: boolean;
  };
  createdAt: string;
  updatedAt: string;
  letterDocType: string | null;
}

export interface LetterOption {
  id: string;
  label: string;
}

interface DeadlineManagerProps {
  initialDeadlines: DeadlineItem[];
  letters: LetterOption[];
  today: string;
}

function sortDeadlines(items: DeadlineItem[]): DeadlineItem[] {
  return [...items].sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    const byCreated = a.createdAt.localeCompare(b.createdAt);
    if (byCreated !== 0) return byCreated;
    return a.id.localeCompare(b.id);
  });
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

function errorMessageFrom(data: unknown, fallback: string): string {
  if (
    data &&
    typeof data === "object" &&
    "error" in data &&
    typeof (data as { error?: unknown }).error === "string"
  ) {
    return (data as { error: string }).error;
  }
  return fallback;
}

export function DeadlineManager({
  initialDeadlines,
  letters,
  today,
}: DeadlineManagerProps) {
  const [deadlines, setDeadlines] = useState<DeadlineItem[]>(() =>
    sortDeadlines(initialDeadlines),
  );
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [timeText, setTimeText] = useState("");
  const [letterId, setLetterId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editTimeText, setEditTimeText] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const upcoming = deadlines.filter(
    (item) => !item.done && item.date >= today,
  );
  const overdue = deadlines.filter((item) => !item.done && item.date < today);
  const done = deadlines.filter((item) => item.done);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creating) return;
    setFormError(null);
    setActionError(null);
    if (!title.trim()) {
      setFormError("Enter a title for this deadline.");
      return;
    }
    if (!date) {
      setFormError("Choose a date for this deadline.");
      return;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/deadlines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          date,
          timeText: timeText.trim() || undefined,
          letterId: letterId || undefined,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        deadline?: DeadlineItem;
      } | null;
      if (!response.ok || !data?.ok || !data.deadline) {
        setFormError(
          errorMessageFrom(
            data,
            "We could not add this deadline. Please try again.",
          ),
        );
        return;
      }
      setDeadlines((current) => sortDeadlines([...current, data.deadline!]));
      setTitle("");
      setDate("");
      setTimeText("");
      setLetterId("");
    } catch {
      setFormError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setCreating(false);
    }
  };

  const replaceDeadline = (updated: DeadlineItem) => {
    setDeadlines((current) =>
      sortDeadlines(
        current.map((item) => (item.id === updated.id ? updated : item)),
      ),
    );
  };

  const handleToggleDone = async (item: DeadlineItem) => {
    if (busyId) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      const response = await fetch(`/api/deadlines/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: !item.done }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        deadline?: DeadlineItem;
      } | null;
      if (!response.ok || !data?.ok || !data.deadline) {
        setActionError(
          errorMessageFrom(
            data,
            "We could not update this deadline. Please try again.",
          ),
        );
        return;
      }
      replaceDeadline(data.deadline);
    } catch {
      setActionError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: DeadlineItem) => {
    if (busyId) return;
    const confirmed = window.confirm(
      `Delete the deadline "${item.title}"? This cannot be undone.`,
    );
    if (!confirmed) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      const response = await fetch(`/api/deadlines/${item.id}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !data?.ok) {
        setActionError(
          errorMessageFrom(
            data,
            "We could not delete this deadline. Please try again.",
          ),
        );
        return;
      }
      setDeadlines((current) => current.filter((entry) => entry.id !== item.id));
      if (editingId === item.id) setEditingId(null);
    } catch {
      setActionError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = (item: DeadlineItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDate(item.date);
    setEditTimeText(item.timeText || "");
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditError(null);
  };

  const handleSaveEdit = async (
    event: FormEvent<HTMLFormElement>,
    item: DeadlineItem,
  ) => {
    event.preventDefault();
    if (savingEdit) return;
    setEditError(null);
    if (!editTitle.trim()) {
      setEditError("Enter a title for this deadline.");
      return;
    }
    if (!editDate) {
      setEditError("Choose a date for this deadline.");
      return;
    }
    setSavingEdit(true);
    try {
      const response = await fetch(`/api/deadlines/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          date: editDate,
          timeText: editTimeText.trim() || null,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        deadline?: DeadlineItem;
      } | null;
      if (!response.ok || !data?.ok || !data.deadline) {
        setEditError(
          errorMessageFrom(
            data,
            "We could not update this deadline. Please try again.",
          ),
        );
        return;
      }
      replaceDeadline(data.deadline);
      setEditingId(null);
    } catch {
      setEditError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const renderItem = (item: DeadlineItem, isOverdue: boolean) => {
    const busy = busyId === item.id;
    const isEditing = editingId === item.id;
    return (
      <li key={item.id} className={`card ${styles.item}`}>
        {isEditing ? (
          <form
            className={styles.editForm}
            onSubmit={(event) => handleSaveEdit(event, item)}
            noValidate
          >
            <div className={styles.editGrid}>
              <div className="field">
                <label className="label" htmlFor={`edit-title-${item.id}`}>
                  Title
                </label>
                <input
                  id={`edit-title-${item.id}`}
                  className="input"
                  type="text"
                  value={editTitle}
                  maxLength={140}
                  onChange={(event) => setEditTitle(event.target.value)}
                  disabled={savingEdit}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor={`edit-date-${item.id}`}>
                  Date
                </label>
                <input
                  id={`edit-date-${item.id}`}
                  className="input"
                  type="date"
                  value={editDate}
                  onChange={(event) => setEditDate(event.target.value)}
                  disabled={savingEdit}
                  required
                />
              </div>
              <div className="field">
                <label className="label" htmlFor={`edit-time-${item.id}`}>
                  Time or note (optional)
                </label>
                <input
                  id={`edit-time-${item.id}`}
                  className="input"
                  type="text"
                  value={editTimeText}
                  maxLength={80}
                  placeholder="e.g. 5:00 PM or before noon"
                  onChange={(event) => setEditTimeText(event.target.value)}
                  disabled={savingEdit}
                />
              </div>
            </div>
            {editError ? (
              <p className="error-text" role="alert">
                {editError}
              </p>
            ) : null}
            <div className={styles.actions}>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={savingEdit}
              >
                {savingEdit ? "Saving..." : "Save changes"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={cancelEdit}
                disabled={savingEdit}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className={styles.itemTop}>
              <h3 className={styles.itemTitle}>{item.title}</h3>
              <div className="status-row">
                {isOverdue ? (
                  <span className={`badge ${styles.overdueBadge}`}>Overdue</span>
                ) : null}
                {item.done ? (
                  <span className={`badge ${styles.doneBadge}`}>Done</span>
                ) : null}
              </div>
            </div>
            <div className={styles.itemMeta}>
              <time dateTime={item.date} className={styles.dateText}>
                {formatDeadlineDate(item.date)}
              </time>
              {item.timeText ? (
                <span className={styles.timeText}>{item.timeText}</span>
              ) : null}
            </div>
            {item.letterId ? (
              <p className={styles.letterLinkRow}>
                <span className={styles.letterLabel}>
                  {item.letterDocType
                    ? `From: ${item.letterDocType}`
                    : "Linked letter"}
                </span>
                <Link
                  className={styles.letterLink}
                  href={`/app/letters/${item.letterId}`}
                >
                  View letter summary
                </Link>
              </p>
            ) : null}
            <div className={styles.actions}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleToggleDone(item)}
                disabled={busy}
              >
                {busy
                  ? "Updating..."
                  : item.done
                    ? "Mark not done"
                    : "Mark done"}
              </button>
              <a
                className="btn btn-secondary btn-sm"
                href={`/api/deadlines/${item.id}/ics`}
                download
              >
                Add to calendar
              </a>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => startEdit(item)}
                disabled={busy}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => handleDelete(item)}
                disabled={busy}
              >
                Delete
              </button>
            </div>
          </>
        )}
      </li>
    );
  };

  return (
    <div className={styles.wrap}>
      {deadlines.length === 0 ? (
        <section className={`card card-warm ${styles.empty}`}>
          <h2 className="card-title">No deadlines yet</h2>
          <p className="card-text">
            Deadlines from your letters show up here, and you can add your own
            dates too. Send a letter and PlainLetter will find the dates in it.
          </p>
          <div className={styles.emptyActions}>
            <Link className="btn btn-primary btn-sm" href="/app/new">
              Send a letter
            </Link>
          </div>
        </section>
      ) : null}

      <section className={`card ${styles.formCard}`} aria-labelledby="add-deadline-title">
        <h2 id="add-deadline-title" className={styles.sectionTitle}>
          Add a deadline
        </h2>
        <p className={styles.sectionHint}>
          Everyone in your family workspace can see these deadlines.
        </p>
        <form className={styles.form} onSubmit={handleCreate} noValidate>
          <div className={styles.formGrid}>
            <div className="field">
              <label className="label" htmlFor="deadline-title">
                Title
              </label>
              <input
                id="deadline-title"
                className="input"
                type="text"
                name="title"
                value={title}
                maxLength={140}
                placeholder="e.g. Reply to the IRS notice"
                onChange={(event) => {
                  setTitle(event.target.value);
                  setFormError(null);
                }}
                aria-invalid={formError && !title.trim() ? true : undefined}
                disabled={creating}
                required
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="deadline-date">
                Date
              </label>
              <input
                id="deadline-date"
                className="input"
                type="date"
                name="date"
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  setFormError(null);
                }}
                aria-invalid={formError && !date ? true : undefined}
                disabled={creating}
                required
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="deadline-time">
                Time or note (optional)
              </label>
              <input
                id="deadline-time"
                className="input"
                type="text"
                name="timeText"
                value={timeText}
                maxLength={80}
                placeholder="e.g. 5:00 PM or before noon"
                onChange={(event) => setTimeText(event.target.value)}
                disabled={creating}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="deadline-letter">
                Linked letter (optional)
              </label>
              <select
                id="deadline-letter"
                className="input"
                name="letterId"
                value={letterId}
                onChange={(event) => setLetterId(event.target.value)}
                disabled={creating}
              >
                <option value="">No linked letter</option>
                {letters.map((letter) => (
                  <option key={letter.id} value={letter.id}>
                    {letter.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {formError ? (
            <p className="error-text" role="alert">
              {formError}
            </p>
          ) : null}
          <div className={styles.formActions}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={creating}
            >
              {creating ? "Adding..." : "Add deadline"}
            </button>
          </div>
        </form>
      </section>

      {actionError ? (
        <p className="error-text" role="alert">
          {actionError}
        </p>
      ) : null}

      <section className={styles.section} aria-labelledby="upcoming-title">
        <div className={styles.sectionHead}>
          <h2 id="upcoming-title" className={styles.sectionTitle}>
            Upcoming
          </h2>
          <span className={styles.count}>{upcoming.length}</span>
        </div>
        {upcoming.length > 0 ? (
          <ul className={styles.list}>
            {upcoming.map((item) => renderItem(item, false))}
          </ul>
        ) : (
          <p className={styles.emptyLine}>No upcoming deadlines.</p>
        )}
      </section>

      <section className={styles.section} aria-labelledby="overdue-title">
        <div className={styles.sectionHead}>
          <h2 id="overdue-title" className={styles.sectionTitle}>
            Overdue
          </h2>
          <span className={styles.count}>{overdue.length}</span>
        </div>
        {overdue.length > 0 ? (
          <ul className={styles.list}>
            {overdue.map((item) => renderItem(item, true))}
          </ul>
        ) : (
          <p className={styles.emptyLine}>No overdue deadlines.</p>
        )}
      </section>

      <section className={styles.section} aria-labelledby="done-title">
        <div className={styles.sectionHead}>
          <h2 id="done-title" className={styles.sectionTitle}>
            Done
          </h2>
          <span className={styles.count}>{done.length}</span>
        </div>
        {done.length > 0 ? (
          <ul className={styles.list}>
            {done.map((item) => renderItem(item, false))}
          </ul>
        ) : (
          <p className={styles.emptyLine}>Nothing marked done yet.</p>
        )}
      </section>

      <p className="note">{DISCLAIMER}</p>
    </div>
  );
}
