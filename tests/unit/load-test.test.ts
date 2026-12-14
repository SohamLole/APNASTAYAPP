import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { afterAll, beforeAll, expect, it } from "vitest";

const server = createServer((request, response) => {
  if (request.url === "/redirect") {
    response.writeHead(302, { Location: "/login" });
    response.end();
  } else if (request.url === "/stream-error") {
    response.writeHead(200);
    response.end('page failed {"digest":"private"}');
  } else {
    response.end("Fixture page");
  }
});
let origin: string;
beforeAll(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing fixture address");
  origin = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

async function run(paths: string, users = 2) {
  const child = spawn(
    process.execPath,
    ["scripts/verification/load-test.mjs"],
    {
      windowsHide: true,
      env: {
        ...process.env,
        LOAD_TEST_URL: origin,
        LOAD_TEST_PATHS: paths,
        LOAD_TEST_USERS: String(users),
        LOAD_TEST_SECONDS: "1",
        LOAD_TEST_THINK_MS: "50",
        LOAD_TEST_MAX_P95_MS: "5000",
        LOAD_TEST_SESSIONS_FILE: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let stdout = "",
    stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk.toString()));
  child.stderr.on("data", (chunk) => (stderr += chunk.toString()));
  const [code] = await once(child, "close");
  return { code, stdout, stderr };
}

it("generates and reports 100 virtual users against a local HTTP fixture", async () => {
  const result = await run("/", 100);
  expect(result.code).toBe(0);
  const report = JSON.parse(result.stdout);
  expect(report).toMatchObject({
    users: 100,
    authenticated: false,
    passed: true,
  });
  expect(report.routes[0].requests).toBeGreaterThanOrEqual(100);
  expect(report.routes[0].failures).toBe(0);
});

it("counts login redirects and streamed errors as failures", async () => {
  const result = await run("/redirect,/stream-error");
  expect(result.code).toBe(1);
  const report = JSON.parse(result.stdout);
  expect(report.passed).toBe(false);
  for (const route of report.routes)
    expect(route.failures).toBe(route.requests);
});

it("refuses to count anonymous requests as authenticated portal traffic", async () => {
  const result = await run("/tenant");
  expect(result.code).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("configuration or execution failed");
});
