import { expect, it } from "vitest";
import { parseSearch, rentPaise, searchHref } from "@/domain/discovery/search";
import { parseEnvironment } from "@/server/config/env";
it("uses exact integer money and deterministic URLs", () => {
  expect(rentPaise("12345.67")).toBe(1234567n);
  const filters = parseSearch({
    location: "  Baner  ",
    minRent: "8000.01",
    maxRent: "12345.67",
    sharing: "double",
    available: "true",
    amenities: "wifi,ac,wifi",
    sort: "price-asc",
    page: "2",
  });
  expect(filters.amenities).toEqual(["ac", "wifi"]);
  expect(searchHref(filters)).toBe(
    "/pg?location=Baner&minRent=8000.01&maxRent=12345.67&sharing=double&available=true&amenities=ac%2Cwifi&sort=price-asc&page=2",
  );
  expect(
    parseSearch(
      Object.fromEntries(
        new URL(searchHref(filters), "https://example.invalid").searchParams,
      ),
    ),
  ).toEqual(filters);
});
it.each([
  { minRent: "-1" },
  { minRent: "1e4" },
  { minRent: "1.001" },
  { minRent: "1000001" },
  { minRent: "100", maxRent: "99.99" },
  { page: "0" },
  { page: "99999" },
  { sort: "distance" },
  { available: "yes" },
  { sharing: "../secret" },
  { amenities: "wifi,<script>" },
  { location: ["a", "b"] },
  { role: "SUPER_ADMIN" },
])("rejects malformed filters: %j", (input) => {
  expect(() => parseSearch(input)).toThrow();
});
it("rejects the development flag in production before enabling any capability", () => {
  expect(() =>
    parseEnvironment(
      {
        DATABASE_URL: "postgresql://localhost/test",
        AUTH_SECRET: "x".repeat(40),
        APP_URL: "https://example.invalid",
        EMAIL_PROVIDER: "smtp",
        APNASTAY_DEV_LOGIN_ENABLED: "true",
      },
      true,
    ),
  ).toThrow("APNASTAY_DEV_LOGIN_ENABLED");
});
