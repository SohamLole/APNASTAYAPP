import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  locationHref,
  parseLocation,
  LOCATION_MAX_LENGTH,
} from "@/domain/discovery/search";
import {
  bedAvailabilityLabel,
  parsePublicSlug,
  type PublicProperty,
} from "@/domain/discovery/public-property";
import { PublicPropertyTile } from "@/frontend/components/discovery/public-property-tile";
import { DiscoveryState } from "@/frontend/components/discovery/discovery-state";
import { PropertyImage } from "@/frontend/components/discovery/property-image";

it.each([
  [0, "Sold out"],
  [1, "Only 1 left"],
  [2, "Only 2 left"],
  [3, "Only 3 left"],
  [4, "Only 4 left"],
  [5, "Available"],
  [6, "Available"],
])("labels %i available beds as %s", (count, label) => {
  expect(bedAvailabilityLabel(count)).toBe(label);
});

const fixture: PublicProperty = {
  slug: "test-residence-alpha",
  name: "Test Residence Alpha",
  ownership: "PARTNER",
  publicLocationLabel: null,
  shortDescription: null,
  coverImagePath: null,
  startingRentPaise: null,
  currency: "INR",
};

describe("public search boundary", () => {
  it("normalizes Unicode and whitespace and encodes navigation", () => {
    const result = parseLocation("  Ａrea & नगर  ");
    expect(result).toEqual({ success: true, value: "Area & नगर" });
    if (result.success)
      expect(locationHref(result.value)).toBe(
        "/pg?location=Area+%26+%E0%A4%A8%E0%A4%97%E0%A4%B0",
      );
  });
  it("intentionally browses all PGs for an empty location", () => {
    expect(parseLocation("   ")).toEqual({ success: true, value: "" });
    expect(parseLocation(undefined)).toEqual({ success: true, value: "" });
    expect(locationHref("")).toBe("/pg");
  });
  it("treats malicious-looking values as data, never a route or HTML", () => {
    const input = '<script>alert("x")</script>&location=elsewhere';
    expect(parseLocation(input)).toEqual({ success: true, value: input });
    const url = new URL(locationHref(input), "https://example.invalid");
    expect(url.pathname).toBe("/pg");
    expect([...url.searchParams]).toEqual([["location", input]]);
  });
  it("rejects excessive input, repeated query values and control characters", () => {
    for (const value of [
      "x".repeat(LOCATION_MAX_LENGTH + 1),
      ["a", "b"],
      "a\u0000b",
      "a\u202eb",
    ])
      expect(parseLocation(value).success).toBe(false);
    expect(parseLocation("x".repeat(LOCATION_MAX_LENGTH)).success).toBe(true);
  });
  it("accepts only bounded public slugs", () => {
    expect(parsePublicSlug("test-residence-alpha")).toBe(
      "test-residence-alpha",
    );
    for (const value of [
      "../admin",
      "UPPER",
      "x".repeat(81),
      ["test"],
      "-bad",
      "bad--slug",
    ])
      expect(parsePublicSlug(value)).toBeNull();
  });
});

describe("factual property presentation", () => {
  it("adds a supporting crop only for a distinct approved public photograph", () => {
    const property = {
      ...fixture,
      coverImagePath: "/properties/test-cover.webp",
    };
    const render = (src?: string, cover = property.coverImagePath) =>
      renderToStaticMarkup(
        createElement(PublicPropertyTile, {
          property: { ...property, coverImagePath: cover },
          supportingImage: src
            ? { src, alt: "Genuine supporting detail" }
            : undefined,
          mediaFormat: "portrait",
        }),
      );
    expect((render().match(/<img /g) ?? []).length).toBe(1);
    for (const src of [
      property.coverImagePath,
      "https://example.invalid/fake.jpg",
      "/private/detail.jpg",
    ]) {
      expect(render(src)).not.toContain("property-media-secondary");
    }
    expect(render("/properties/test-detail.webp", "")).not.toContain("<img");
    const pair = render("/properties/test-detail.webp");
    expect((pair.match(/<img /g) ?? []).length).toBe(2);
    expect(pair).toContain('alt="Genuine supporting detail"');
    expect(pair).not.toContain("style=");
  });
  it("uses optimized responsive images without CSP-blocked inline styles", () => {
    const html = renderToStaticMarkup(
      createElement(PropertyImage, {
        src: "/properties/test-image.webp",
        name: "Test Residence Alpha",
      }),
    );
    expect(html).toContain("srcSet=");
    expect(html).toContain("/_next/image?");
    expect(html).not.toContain("style=");
  });
  it.each(["PARTNER", "APNASTAY"] as const)(
    "does not invent claims for %s",
    (ownership) => {
      const html = renderToStaticMarkup(
        createElement(PublicPropertyTile, {
          property: { ...fixture, ownership },
        }),
      );
      expect(html).toContain(
        ownership === "PARTNER" ? "Partner property" : "Managed by APNASTAY",
      );
      expect(html).toContain("Contact for pricing");
      expect(html).toContain("Property photography to come");
      expect(html).not.toMatch(/verified|rating|5\.0|₹0|Available|<img/i);
      expect(html).toContain("/pg/test-residence-alpha");
    },
  );
  it("formats authoritative rent exactly and escapes listing copy", () => {
    const html = renderToStaticMarkup(
      createElement(PublicPropertyTile, {
        property: {
          ...fixture,
          name: '<script>alert("x")</script>',
          startingRentPaise: "1234567",
        },
      }),
    );
    expect(html).toContain("₹12,345.67");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
  it("distinguishes empty listings from a discreet failure", () => {
    expect(renderToStaticMarkup(createElement(DiscoveryState))).toContain(
      "New homes are being prepared",
    );
    expect(
      renderToStaticMarkup(
        createElement(DiscoveryState, { unavailable: true }),
      ),
    ).toContain("A short pause in discovery");
  });
});

const repository = vi.hoisted(() => ({
  getHomepagePublicProperties: vi.fn(),
  getPublishedProperty: vi.fn(),
}));
vi.mock("@/server/repositories/public-properties", () => repository);
import { loadPublicDiscovery } from "@/server/services/properties/public-discovery";

it("returns a safe failure and logs a reference without private error details", async () => {
  repository.getHomepagePublicProperties.mockRejectedValueOnce(
    new Error("Prisma password=secret SELECT private_id FROM /internal/path"),
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await loadPublicDiscovery()).toEqual({
      status: "unavailable",
      properties: [],
    });
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.parse(log.mock.calls[0][0])).toEqual({
      event: "public_discovery_unavailable",
      errorId: expect.any(String),
      errorType: "Error",
    });
    expect(log.mock.calls[0][0]).not.toMatch(
      /password|secret|SELECT|private_id|internal/,
    );
  } finally {
    log.mockRestore();
  }
});
