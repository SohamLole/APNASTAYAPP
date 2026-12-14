import { afterEach, expect, it, vi } from "vitest";
import { errorResponse } from "@/server/security/http";
import { logServerError } from "@/server/security/diagnostics";

afterEach(() => vi.restoreAllMocks());

it("logs database error codes without SQL, credentials, metadata or stacks", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const error = Object.assign(
    new Error("postgresql://private:password@database/private"),
    {
      name: "PrismaClientKnownRequestError",
      code: "P2010",
      meta: {
        code: "42501",
        query: "private SQL",
        message: "private metadata",
      },
    },
  );
  const errorId = logServerError("request_failed", error);
  expect(JSON.parse(log.mock.calls[0][0])).toEqual({
    event: "request_failed",
    errorId,
    errorType: "PrismaClientKnownRequestError",
    code: "P2010",
    databaseCode: "42501",
  });
  expect(log.mock.calls[0][0]).not.toMatch(/password|private|stack|query/);
});

it("does not log arbitrary error names or codes", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  logServerError("public_search_unavailable", {
    name: "private data",
    code: "secret",
    meta: { code: "secret" },
  });
  expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({
    errorType: "UnknownError",
  });
  expect(log.mock.calls[0][0]).not.toMatch(/private|secret/);
});

it("correlates a server-render failure with the reference shown by Next.js", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  logServerError(
    "server_render_failed",
    Object.assign(new Error("private query"), {
      code: "P2028",
      digest: "1234567890",
    }),
  );
  expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({
    event: "server_render_failed",
    code: "P2028",
    digest: "1234567890",
  });
  expect(log.mock.calls[0][0]).not.toContain("private");
});

it("returns a reference matching the server log without exposing error details", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const response = errorResponse(
    Object.assign(new Error("private transaction details"), { code: "P2028" }),
  );
  const body = await response.json();
  expect(response.status).toBe(500);
  expect(body.errorId).toBe(JSON.parse(log.mock.calls[0][0]).errorId);
  expect(body.error).not.toContain("private");
  expect(body.code).toBeUndefined();
});
