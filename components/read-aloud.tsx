"use client";

import { useEffect, useState } from "react";
import styles from "./read-aloud.module.css";

interface ReadAloudProps {
  text: string;
  language: string;
}

const LANGUAGE_CODES: Record<string, string> = {
  English: "en-US",
  Spanish: "es-ES",
  Vietnamese: "vi-VN",
  "Chinese (Simplified)": "zh-CN",
  Tagalog: "fil-PH",
  Korean: "ko-KR",
  Arabic: "ar-SA",
  Hindi: "hi-IN",
  "Another language": "en-US",
};

export function ReadAloud({ text, language }: ReadAloudProps) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [status, setStatus] = useState<"idle" | "speaking" | "paused">("idle");

  useEffect(() => {
    const ok =
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof window.SpeechSynthesisUtterance !== "undefined";
    setSupported(ok);
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  if (supported === false) return null;

  const startSpeaking = () => {
    if (supported !== true || typeof window === "undefined" || !text.trim()) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = LANGUAGE_CODES[language] || "en-US";
    utterance.rate = 0.95;
    utterance.onend = () => setStatus("idle");
    utterance.onerror = () => setStatus("idle");
    synth.speak(utterance);
    setStatus("speaking");
  };

  const handlePlay = () => {
    if (supported !== true) return;
    if (status === "paused" && typeof window !== "undefined") {
      window.speechSynthesis.resume();
      setStatus("speaking");
      return;
    }
    startSpeaking();
  };

  const handlePause = () => {
    if (supported !== true || typeof window === "undefined") return;
    window.speechSynthesis.pause();
    setStatus("paused");
  };

  const handleStop = () => {
    if (supported !== true || typeof window === "undefined") return;
    window.speechSynthesis.cancel();
    setStatus("idle");
  };

  return (
    <div className={styles.readAloud} role="group" aria-label="Read this summary aloud">
      <span className={styles.label}>Listen</span>
      <div className={styles.buttons}>
        {status === "speaking" ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handlePause}
            disabled={supported !== true}
          >
            Pause
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handlePlay}
            disabled={supported !== true}
          >
            {status === "paused" ? "Resume" : "Read aloud"}
          </button>
        )}
        {status !== "idle" ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleStop}
            disabled={supported !== true}
          >
            Stop
          </button>
        ) : null}
      </div>
      <span className={styles.status} aria-live="polite">
        {status === "speaking"
          ? "Reading aloud."
          : status === "paused"
            ? "Paused."
            : ""}
      </span>
    </div>
  );
}
