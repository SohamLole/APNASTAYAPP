"use client";
import { useRef, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  searchHref,
  parseSearch,
  type SearchFilters,
} from "@/domain/discovery/search";

type Options = {
  sharing: { slug: string; name: string }[];
  amenities: { slug: string; name: string }[];
};
export function SearchFiltersPanel({
  filters,
  options,
}: {
  filters: SearchFilters;
  options: Options;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = Object.fromEntries(data.entries()) as Record<string, string>;
    params.amenities = data.getAll("amenities").join(",");
    try {
      const href = searchHref(parseSearch(params));
      dialog.current?.close();
      router.push(href);
    } catch {
      dialog.current?.close();
      router.push(`/pg?${new URLSearchParams(params)}`);
    }
  }
  function containFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const nodes = dialog.current?.querySelectorAll<HTMLElement>(
      "a[href], button, input, select",
    );
    if (!nodes?.length) return;
    const first = nodes[0],
      last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  const form = (prefix: string) => (
    <form action="/pg" onSubmit={apply} className="pg-filter-form">
      <input type="hidden" name="location" value={filters.location} />
      <div className="pg-filter-fields">
        <label htmlFor={`${prefix}-min`}>
          Minimum rent / month
          <input
            id={`${prefix}-min`}
            name="minRent"
            inputMode="decimal"
            placeholder="₹ Min"
            defaultValue={filters.minRent}
            pattern="[0-9]{1,7}(\.[0-9]{1,2})?"
            maxLength={10}
          />
        </label>
        <label htmlFor={`${prefix}-max`}>
          Maximum rent / month
          <input
            id={`${prefix}-max`}
            name="maxRent"
            inputMode="decimal"
            placeholder="₹ Max"
            defaultValue={filters.maxRent}
            pattern="[0-9]{1,7}(\.[0-9]{1,2})?"
            maxLength={10}
          />
        </label>
        <label htmlFor={`${prefix}-sharing`}>
          Room / sharing type
          <select
            id={`${prefix}-sharing`}
            name="sharing"
            defaultValue={filters.sharing}
          >
            <option value="">All room types</option>
            {options.sharing.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor={`${prefix}-sort`}>
          Sort by
          <select id={`${prefix}-sort`} name="sort" defaultValue={filters.sort}>
            <option value="relevance">Relevance</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="availability">Availability</option>
          </select>
        </label>
      </div>
      <div className="pg-filter-footer">
        <label className="pg-checkbox">
          <input
            type="checkbox"
            name="available"
            value="true"
            defaultChecked={filters.available}
          />
          Available now
        </label>
        {options.amenities.length > 0 && (
          <fieldset>
            <legend>Amenities · match all selected</legend>
            <div className="pg-amenity-options">
              {options.amenities.map((a) => (
                <label className="pg-checkbox" key={a.slug}>
                  <input
                    type="checkbox"
                    name="amenities"
                    value={a.slug}
                    defaultChecked={filters.amenities.includes(a.slug)}
                  />
                  {a.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="pg-filter-actions">
          <Link
            href="/pg"
            onClick={() => dialog.current?.close()}
            className="text-link"
          >
            Clear all
          </Link>
          <button className="button" type="submit">
            Apply filters
          </button>
        </div>
      </div>
    </form>
  );
  return (
    <>
      <div className="pg-desktop-filters">{form("desktop")}</div>
      <button
        ref={trigger}
        className="button pg-mobile-filter-trigger"
        onClick={() => dialog.current?.showModal()}
      >
        Filters & sort
      </button>
      <dialog
        ref={dialog}
        className="pg-filter-dialog"
        aria-labelledby="filter-title"
        onKeyDown={containFocus}
        onClose={() => trigger.current?.focus()}
      >
        <div className="pg-dialog-heading">
          <h2 id="filter-title">Make it your kind of stay.</h2>
          <button
            className="menu-trigger"
            onClick={() => dialog.current?.close()}
          >
            Close filters
          </button>
        </div>
        {form("mobile")}
      </dialog>
    </>
  );
}
