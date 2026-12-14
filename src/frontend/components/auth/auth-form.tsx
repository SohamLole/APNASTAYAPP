"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/frontend/components/ui/button";
import { FormField } from "@/frontend/components/ui/form-field";

export function AuthForm({
  mode,
  development = false,
}: {
  mode: "login" | "activate";
  development?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const token = useRef<HTMLInputElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (mode === "activate" && token.current) {
      const fragmentToken = new URLSearchParams(
        window.location.hash.slice(1),
      ).get("token");
      // Idempotent under Strict Mode's effect replay: preserve the captured token.
      if (fragmentToken) token.current.value = fragmentToken;
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    const form = new FormData(event.currentTarget);
    const body =
      mode === "login"
        ? { email: form.get("email"), password: form.get("password") }
        : { token: form.get("token"), password: form.get("password") };
    try {
      const response = await fetch(
        mode === "login"
          ? "/api/auth/sign-in/email"
          : "/api/invitations/activate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) {
        setError(
          response.status === 429
            ? "Please wait before trying again."
            : mode === "login"
              ? "We couldn’t sign you in. Check your details and make sure you have verified your email."
              : "This verification link could not be used. It may have expired or already been used. Partners can request a new link from Partner With Us; invited members can ask their contact to resend it.",
        );
        setTimeout(() => message.current?.focus(), 0);
      } else if (mode === "login") {
        router.replace("/account");
        router.refresh();
      } else {
        setComplete(true);
      }
    } catch {
      setError("We couldn’t connect. Please try again.");
    } finally {
      setPending(false);
    }
  }
  if (complete)
    return (
      <div role="status">
        <p className="form-success">
          Your email is verified and your password is set.
        </p>
        <Link className="text-link" href="/login">
          Continue to login <span aria-hidden="true">→</span>
        </Link>
      </div>
    );
  return (
    <form className="form-stack" onSubmit={submit} aria-busy={pending}>
      {mode === "login" && (
        <FormField
          id="email"
          name="email"
          label={
            development ? "Email address or development alias" : "Email address"
          }
          type={development ? "text" : "email"}
          autoComplete="username"
          required
          maxLength={254}
        />
      )}
      {mode === "activate" && <input ref={token} type="hidden" name="token" />}
      <FormField
        id="password"
        name="password"
        label={mode === "login" ? "Password" : "Choose your password"}
        type="password"
        autoComplete={mode === "login" ? "current-password" : "new-password"}
        minLength={mode === "activate" ? 15 : undefined}
        maxLength={128}
        required
        hint={
          mode === "activate"
            ? "Use 15–128 characters. A long, memorable passphrase works well."
            : undefined
        }
      />
      <p ref={message} tabIndex={-1} className="form-error" role="alert">
        {error}
      </p>
      <Button type="submit" disabled={pending}>
        {pending
          ? "Please wait…"
          : mode === "login"
            ? "Login"
            : "Verify email & activate"}
        <span aria-hidden="true">→</span>
      </Button>
    </form>
  );
}
