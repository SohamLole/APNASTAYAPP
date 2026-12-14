"use client";

import { useState } from "react";

const fragments = [
  {
    id: "rent",
    title: "Rent & receipts",
    description: "Your essentials, together",
    icon: (
      <>
        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
        <path d="M9 8h6M9 12h6" />
      </>
    ),
  },
  {
    id: "maintenance",
    title: "Maintenance request",
    description: "A place for the everyday",
    icon: (
      <path d="M14 4a6 6 0 0 0-7 7L3 15a3 3 0 0 0 4 4l4-4a6 6 0 0 0 7-7l-4 4-3-3 3-5Z" />
    ),
  },
  {
    id: "notices",
    title: "House notices",
    description: "Keep in the loop",
    icon: <path d="M5 9h5l9-4v14l-9-4H5V9ZM8 15l1 6h4l-2-6" />,
  },
] as const;

/** Clearly labelled concept; never a product screenshot or resident data. */
export function ConnectedStayStudy() {
  const [activeFragment, setActiveFragment] = useState<number | null>(null);
  const active = activeFragment === null ? null : fragments[activeFragment];

  return (
    <figure className="stay-study">
      <div className="stay-space" aria-hidden="true">
        <span className="stay-wall" />
        <span className="stay-door" />
        <span className="stay-accent" />
      </div>
      <div className="stay-fragments">
        <p className="stay-fragments-label" aria-live="polite">
          {active ? (
            <>
              <span>{String((activeFragment ?? 0) + 1).padStart(2, "0")}</span>
              {active.title}
            </>
          ) : (
            "A more connected everyday"
          )}
        </p>
        {fragments.map((fragment, index) => {
          const isActive = index === activeFragment;

          return (
            <button
              key={fragment.id}
              type="button"
              className="stay-fragment"
              aria-pressed={isActive}
              onClick={() => setActiveFragment(isActive ? null : index)}
            >
              <span className="stay-icon" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                >
                  {fragment.icon}
                </svg>
              </span>
              <span className="stay-fragment-copy">
                {fragment.title}
                <small>{fragment.description}</small>
              </span>
              <span className="stay-fragment-state" aria-hidden="true">
                {isActive ? "Selected" : "Explore"}
                <span>↗</span>
              </span>
            </button>
          );
        })}
      </div>
      <figcaption>
        <span>Connected-stay concept · tools are being built</span>
        <span>Choose a card to explore</span>
      </figcaption>
    </figure>
  );
}
