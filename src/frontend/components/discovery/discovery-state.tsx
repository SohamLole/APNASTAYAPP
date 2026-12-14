import Link from "next/link";
export function DiscoveryState({
  unavailable = false,
}: {
  unavailable?: boolean;
}) {
  return (
    <div className="discovery-state">
      <span className="discovery-state-mark" aria-hidden="true">
        ↗
      </span>
      <div>
        <h3>
          {unavailable
            ? "A short pause in discovery."
            : "New homes are being prepared for listing."}
        </h3>
        <p>
          {unavailable
            ? "We can’t show the listings just now. Please try again a little later."
            : "As places are published, you’ll find them here. A considered start to your next chapter."}
        </p>
      </div>
      <Link className="text-link" href="/contact">
        Contact APNASTAY <span aria-hidden="true">↗</span>
      </Link>
    </div>
  );
}
