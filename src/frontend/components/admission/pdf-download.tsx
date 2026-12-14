"use client";
import { useEffect, useRef, useState } from "react";
export function PdfDownload({ tenancyId }: { tenancyId: string }) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [pdfUrl, setPdfUrl] = useState("");
  const url = useRef("");
  useEffect(
    () => () => {
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );
  async function generate() {
    setPending(true);
    setMessage("");
    setPdfUrl("");
    try {
      const response = await fetch(`/api/admission/records/${tenancyId}`);
      if (!response.ok) throw new Error((await response.json()).error);
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(await response.blob());
      setPdfUrl(url.current);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not generate PDF.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div>
      <button type="button" onClick={generate} disabled={pending}>
        {pending ? "Generating…" : "Generate police record PDF (3 A4 pages)"}
      </button>
      {pdfUrl && (
        <p>
          <a href={pdfUrl} target="_blank" rel="noreferrer">
            Open PDF & print
          </a>{" "}
          ·{" "}
          <a href={pdfUrl} download="tenant-police-record.pdf">
            Download PDF
          </a>
        </p>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
