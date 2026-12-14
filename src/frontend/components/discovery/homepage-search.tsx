"use client";
import Form from "next/form";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import {
  LOCATION_MAX_LENGTH,
  locationHref,
  parseLocation,
} from "@/domain/discovery/search";

export function HomepageSearch({
  initialLocation = "",
}: {
  initialLocation?: string;
}) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseLocation(
      new FormData(event.currentTarget).get("location"),
    );
    if (!result.success) {
      setError(result.message);
      input.current?.focus();
      return;
    }
    setError("");
    router.push(locationHref(result.value));
  }
  return (
    <Form
      action="/pg"
      role="search"
      aria-label="Find a PG by location"
      onSubmit={submit}
      className="homepage-search"
    >
      <div className="search-control">
        <div className="search-location">
          <svg
            className="location-icon"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          <div>
            <label htmlFor={id}>Where would you like to stay?</label>
            <input
              ref={input}
              id={id}
              name="location"
              type="text"
              defaultValue={initialLocation}
              maxLength={LOCATION_MAX_LENGTH}
              placeholder="City, area or neighbourhood"
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
              onChange={() => error && setError("")}
            />
          </div>
        </div>
        <button className="button discovery-button" type="submit">
          Find a PG{" "}
          <span aria-hidden="true">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="M4 12h15m-6-6 6 6-6 6" />
            </svg>
          </span>
        </button>
      </div>
      <p id={`${id}-hint`} className="search-hint">
        Your neighbourhood. Your next chapter.
      </p>
      {error && (
        <p id={`${id}-error`} className="search-error" role="alert">
          {error}
        </p>
      )}
    </Form>
  );
}
