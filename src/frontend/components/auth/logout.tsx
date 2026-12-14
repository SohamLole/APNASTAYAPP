"use client";
import { useState, type ReactNode } from "react";
import { Button } from "@/frontend/components/ui/button";

export function Logout({ icon }: { icon?: ReactNode } = {}) {
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  async function logout() {
    setPending(true);
    setError(false);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error();
      window.location.replace("/");
    } catch {
      setError(true);
      setPending(false);
    }
  }
  return (
    <div>
      <Button secondary onClick={logout} disabled={pending}>
        {icon}
        <span>{pending ? "Signing out…" : "Logout"}</span>
      </Button>
      {error && (
        <p role="alert" className="form-error">
          Try logging out again.
        </p>
      )}
    </div>
  );
}
