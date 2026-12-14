"use client";
export function PrintButton() {
  return (
    <button className="admin-button no-print" onClick={() => window.print()}>
      Print
    </button>
  );
}
