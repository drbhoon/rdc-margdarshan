"use client";
import { useSyncExternalStore } from "react";
const quotes = [
  "A small step, practised daily, becomes a lasting strength.",
  "Ask one thoughtful question. Make room for a new perspective.",
  "Progress grows when learning becomes action.",
  "Listen to understand, then work together to improve.",
  "Good teams make it easier to ask for help.",
  "Reflect on today. Choose one thing to improve tomorrow.",
  "Share your experience. Someone else can grow from it.",
];
const subscribe = (notify: () => void) => {
  const timer = setInterval(notify, 60000);
  return () => clearInterval(timer);
};
const currentDay = () => Math.floor((Date.now() + 19800000) / 86400000) % 7;
export function DailyQuote() {
  const index = useSyncExternalStore(subscribe, currentDay, () => -1);
  if (index < 0) return null;
  return (
    <aside className="card" style={{ background: "#152e48", color: "white" }}>
      <p style={{ fontSize: 12, letterSpacing: 2 }}>TODAY&rsquo;S THOUGHT</p>
      <p style={{ fontSize: 22, margin: "12px 0" }}>{quotes[index]}</p>
      <p style={{ fontSize: 12, opacity: 0.75, marginTop: 12 }}>
        Margdarshan reflections
      </p>
    </aside>
  );
}
