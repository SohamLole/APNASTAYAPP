"use client";

import { useEffect, useState } from "react";

async function markNotice(
  id: string,
  acknowledge: boolean,
  signal?: AbortSignal,
) {
  const response = await fetch("/api/tenant/operations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, acknowledge }),
    signal,
  });
  if (!response.ok)
    throw new Error("The notice could not be updated. Try again.");
}

export function NoticeActions({
  id,
  unread,
  needsAcknowledgement,
}: {
  id: string;
  unread: boolean;
  needsAcknowledgement: boolean;
}) {
  const [status, setStatus] = useState<"idle" | "pending" | "done" | "failed">(
    "idle",
  );
  useEffect(() => {
    if (!unread) return;
    const controller = new AbortController();
    void markNotice(id, false, controller.signal).catch(() => {});
    return () => controller.abort();
  }, [id, unread]);
  if (!needsAcknowledgement) return null;
  if (status === "done") return <p role="status">Acknowledged</p>;
  return (
    <div>
      <button
        type="button"
        className="tenant-button"
        disabled={status === "pending"}
        onClick={async () => {
          setStatus("pending");
          try {
            await markNotice(id, true);
            setStatus("done");
          } catch {
            setStatus("failed");
          }
        }}
      >
        Acknowledge notice
      </button>
      {status === "failed" && (
        <p role="alert">Could not acknowledge this notice. Try again.</p>
      )}
    </div>
  );
}
