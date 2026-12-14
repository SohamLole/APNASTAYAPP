"use client";
import { Button } from "@/frontend/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main-content" className="container public-intro">
      <div>
        <h1>We couldn’t load this page.</h1>
        <p>Please try again in a moment.</p>
        <Button onClick={reset}>Try again</Button>
      </div>
    </main>
  );
}
