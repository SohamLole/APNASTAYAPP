const stages = [
  { title: "Find your place", steps: ["Discover", "Book", "Onboard"] },
  {
    title: "Move in. Make it yours.",
    steps: ["Move in", "Pay rent", "Raise requests"],
  },
  {
    title: "Stay connected",
    steps: ["Receive notices", "Give checkout notice", "Review"],
  },
];

export function JourneySequence() {
  return (
    <div className="journey-marquee">
      <div className="journey-track">
        {[false, true].map((duplicate) => (
          <ol
            key={duplicate ? "duplicate" : "primary"}
            className="journey-sequence"
            aria-label={duplicate ? undefined : "The planned APNASTAY journey"}
            aria-hidden={duplicate || undefined}
          >
            {stages.map((stage, index) => (
              <li key={stage.title}>
                <span className="journey-number" aria-hidden="true">
                  0{index + 1}
                </span>
                <h3>{stage.title}</h3>
                <ol>
                  {stage.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        ))}
      </div>
    </div>
  );
}
