"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export function NoticeTicker({
  notices,
}: {
  notices: { id: string; title: string }[];
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const count = notices.length;
  useEffect(() => {
    if (count < 2 || paused || interacting) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setInterval(() => {
      if (!reducedMotion.matches) setIndex((current) => (current + 1) % count);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [count, paused, interacting]);

  const notice = notices[index % count];
  if (!notice) return null;
  return (
    <aside
      className="tenant-notice-ticker"
      aria-label="Property notice headlines"
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={(event) =>
        setInteracting(event.currentTarget.contains(document.activeElement))
      }
      onFocus={() => setInteracting(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setInteracting(event.currentTarget.matches(":hover"));
      }}
    >
      <Link href="/tenant/notices" className="tenant-notice-label">
        Notices
      </Link>
      <div className="tenant-notice-window">
        <Link
          key={notice.id}
          href={`/tenant/notices?notice=${notice.id}`}
          title={notice.title}
        >
          {notice.title}
        </Link>
      </div>
      {count > 1 && (
        <div className="tenant-notice-controls">
          <button
            type="button"
            aria-pressed={paused}
            className="tenant-notice-pause"
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? "Play" : "Pause"}
          </button>
          <button
            type="button"
            aria-label="Next notice"
            onClick={() => setIndex((value) => (value + 1) % count)}
          >
            ›
          </button>
        </div>
      )}
    </aside>
  );
}
