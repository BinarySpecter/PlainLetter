"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ALLOWED_MIME_TYPES,
  LETTER_TYPES,
  MAX_TEXT_CHARS,
  MAX_UPLOAD_BYTES,
  SUPPORTED_LANGUAGES,
  WHOSE_OPTIONS,
} from "@/lib/options";
import { SAMPLE_META } from "@/lib/samples";
import styles from "./letter-upload-form.module.css";

type Mode = "upload" | "paste" | "sample";

interface LetterUploadFormProps {
  demoMode?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

export function LetterUploadForm({ demoMode = false }: LetterUploadFormProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<Mode>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [sampleId, setSampleId] = useState<string>("");
  const [whose, setWhose] = useState<string>("Myself");
  const [letterType, setLetterType] = useState<string>("Not sure");
  const [language, setLanguage] = useState<string>("English");
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradeLink, setUpgradeLink] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setUpgradeLink(false);
  };

  const handleFileChange = (nextFile: File | null) => {
    setError(null);
    setUpgradeLink(false);
    if (!nextFile) {
      setFile(null);
      return;
    }
    if (nextFile.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setError("This file is larger than 10 MB. Please upload a smaller file.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const type = nextFile.type;
    if (type && !(ALLOWED_MIME_TYPES as readonly string[]).includes(type)) {
      setFile(null);
      setError("Upload a JPG, PNG, WebP, or PDF file.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setFile(nextFile);
  };

  const selectSample = (id: string) => {
    const meta = SAMPLE_META.find((item) => item.id === id);
    setSampleId(id);
    if (meta) setLetterType(meta.letterType);
    setError(null);
    setUpgradeLink(false);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setError(null);
    setUpgradeLink(false);

    if (!consent) {
      setError("Please agree before sending your letter.");
      return;
    }

    const formData = new FormData();
    formData.append("whose", whose);
    formData.append("letterType", letterType);
    formData.append("language", language);
    formData.append("consent", "true");

    if (mode === "upload") {
      if (!file) {
        setError("Choose a file to upload.");
        return;
      }
      formData.append("letter", file, file.name);
    } else if (mode === "paste") {
      if (!text.trim()) {
        setError("Paste the text of your letter.");
        return;
      }
      formData.append("text", text.trim().slice(0, MAX_TEXT_CHARS));
    } else {
      if (!sampleId) {
        setError("Choose a sample letter.");
        return;
      }
      formData.append("sampleId", sampleId);
    }

    setLoading(true);
    try {
      const response = await fetch("/api/letters", {
        method: "POST",
        body: formData,
      });
      let data: {
        ok?: boolean;
        error?: string;
        code?: string;
        upgradePath?: string;
        letter?: { id?: string };
      } | null = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (response.ok && data?.ok && data.letter?.id) {
        router.push(`/app/letters/${data.letter.id}`);
        return;
      }
      const message =
        data?.error ||
        "We could not send this letter right now. Please try again.";
      setError(message);
      if (
        response.status === 403 &&
        (data?.code === "quota" || data?.code === "language")
      ) {
        setUpgradeLink(true);
      }
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      {demoMode ? (
        <p className="note">
          Demo mode is on. Summaries use the built-in sample reader in English
          and Spanish. Add an AI provider key to read photos and other
          languages.
        </p>
      ) : null}

      <div className={styles.modes} role="tablist" aria-label="How to send your letter">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "upload"}
          className={`${styles.modeButton} ${mode === "upload" ? styles.modeActive : ""}`}
          onClick={() => switchMode("upload")}
        >
          Upload file
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "paste"}
          className={`${styles.modeButton} ${mode === "paste" ? styles.modeActive : ""}`}
          onClick={() => switchMode("paste")}
        >
          Paste text
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "sample"}
          className={`${styles.modeButton} ${mode === "sample" ? styles.modeActive : ""}`}
          onClick={() => switchMode("sample")}
        >
          Try a sample
        </button>
      </div>

      <section className={`card ${styles.panel}`} aria-label="Letter source">
        {mode === "upload" ? (
          <div className={styles.panelBody}>
            <div className="field">
              <label className="label" htmlFor="letter-file">
                Letter file
              </label>
              <input
                ref={fileInputRef}
                id="letter-file"
                name="letter"
                type="file"
                className="input"
                accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
                aria-describedby="letter-file-help"
              />
              <p id="letter-file-help" className="help">
                JPG, PNG, WebP, or PDF up to 10 MB. You can black out Social
                Security numbers and full account numbers before uploading.
              </p>
              {file ? (
                <p className={styles.fileMeta} aria-live="polite">
                  Selected: {file.name} ({formatBytes(file.size)})
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        {mode === "paste" ? (
          <div className={styles.panelBody}>
            <div className="field">
              <label className="label" htmlFor="letter-text">
                Letter text
              </label>
              <textarea
                id="letter-text"
                name="text"
                className={`input ${styles.textarea}`}
                rows={10}
                maxLength={MAX_TEXT_CHARS}
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Paste the text of the letter here."
                aria-describedby="letter-text-help"
              />
              <p id="letter-text-help" className="help">
                Up to 60,000 characters. You can remove or black out Social
                Security numbers and account numbers.
              </p>
            </div>
          </div>
        ) : null}

        {mode === "sample" ? (
          <div className={styles.panelBody}>
            <p className="help">
              Sample letters are examples. Amounts, names, and dates are made
              up so you can see how a summary looks.
            </p>
            <div className={styles.samples}>
              {SAMPLE_META.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  className={`${styles.sampleButton} ${
                    sampleId === sample.id ? styles.sampleSelected : ""
                  }`}
                  aria-pressed={sampleId === sample.id}
                  onClick={() => selectSample(sample.id)}
                >
                  <span className={styles.sampleTitle}>{sample.title}</span>
                  <span className={styles.sampleText}>{sample.description}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="card" aria-label="Letter details">
        <div className={styles.fields}>
          <div className="field">
            <label className="label" htmlFor="letter-whose">
              Whose letter is this?
            </label>
            <select
              id="letter-whose"
              name="whose"
              className="input"
              value={whose}
              onChange={(event) => setWhose(event.target.value)}
            >
              {WHOSE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="label" htmlFor="letter-type">
              What kind of letter is it?
            </label>
            <select
              id="letter-type"
              name="letterType"
              className="input"
              value={letterType}
              onChange={(event) => setLetterType(event.target.value)}
            >
              {LETTER_TYPES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="label" htmlFor="letter-language">
              Summary language
            </label>
            <select
              id="letter-language"
              name="language"
              className="input"
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
            >
              {SUPPORTED_LANGUAGES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.consent}>
          <input
            id="letter-consent"
            name="consent"
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <label htmlFor="letter-consent">
            I agree PlainLetter may use this letter to prepare my summary. It is
            deleted within 30 days.
          </label>
        </div>

        {error ? (
          <div className={`error-text ${styles.errorBox}`} role="alert">
            <span>{error}</span>
            {upgradeLink ? (
              <>
                {" "}
                <Link href="/app/billing">See plans and upgrade</Link>
              </>
            ) : null}
          </div>
        ) : null}

        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={loading}
        >
          {loading ? "Sending..." : "Send a letter"}
        </button>

        <p className={styles.disclaimer}>
          PlainLetter explains documents. It is not legal, medical, or tax
          advice.
        </p>
      </section>
    </form>
  );
}
