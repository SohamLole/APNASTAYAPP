import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

function integer(name, fallback, min, max) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  return value;
}

async function main() {
  if (!process.env.LOAD_TEST_URL)
    throw new Error(
      "Set LOAD_TEST_URL to a staging origin before running a load test.",
    );
  const origin = new URL(process.env.LOAD_TEST_URL);
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    throw new Error(
      "LOAD_TEST_URL must be an HTTP(S) origin without credentials.",
    );
  const users = integer("LOAD_TEST_USERS", 10, 1, 100);
  const seconds = integer("LOAD_TEST_SECONDS", 30, 1, 600);
  const thinkMs = integer("LOAD_TEST_THINK_MS", 1000, 0, 60000);
  const maxP95 = integer("LOAD_TEST_MAX_P95_MS", 2000, 1, 120000);
  const timeoutMs = integer("LOAD_TEST_TIMEOUT_MS", 15000, 100, 120000);
  const paths = (process.env.LOAD_TEST_PATHS ?? "/,/pg,/login")
    .split(",")
    .map((path) => path.trim());
  if (
    paths.some(
      (path) =>
        !path.startsWith("/") || new URL(path, origin).origin !== origin.origin,
    )
  )
    throw new Error("LOAD_TEST_PATHS must contain paths on the target origin.");
  let cookies = [];
  if (process.env.LOAD_TEST_SESSIONS_FILE) {
    cookies = JSON.parse(
      await readFile(process.env.LOAD_TEST_SESSIONS_FILE, "utf8"),
    );
    if (
      !Array.isArray(cookies) ||
      cookies.some(
        (cookie) =>
          typeof cookie !== "string" || !cookie.trim() || /[\r\n]/.test(cookie),
      ) ||
      new Set(cookies.slice(0, users)).size < users
    )
      throw new Error(
        "The sessions file must contain one distinct cookie string per virtual user.",
      );
  }
  if (
    paths.some((path) =>
      /^\/(admin|tenant|partner|super-admin|corporate)(\/|\?|$)/.test(path),
    ) &&
    !cookies.length
  )
    throw new Error(
      "Protected paths require LOAD_TEST_SESSIONS_FILE with separate staging sessions.",
    );
  const metrics = new Map(
    paths.map((path) => [
      path,
      {
        samples: [],
        failures: 0,
        statuses: {},
        timeouts: 0,
        transportErrors: 0,
      },
    ]),
  );
  const started = performance.now();
  const deadline = started + seconds * 1000;
  await Promise.all(
    Array.from({ length: users }, async (_, user) => {
      let index = user;
      while (performance.now() < deadline) {
        const path = paths[index++ % paths.length];
        const metric = metrics.get(path);
        const requestStart = performance.now();
        try {
          const response = await fetch(new URL(path, origin), {
            redirect: "manual",
            signal: AbortSignal.timeout(timeoutMs),
            headers: cookies.length ? { cookie: cookies[user] } : undefined,
          });
          // Consume the entire response, including streamed Server Components.
          const body = await response.text();
          metric.statuses[response.status] =
            (metric.statuses[response.status] ?? 0) + 1;
          // Login redirects and Next error pages must not count as successful loads.
          if (
            !response.ok ||
            /"digest"\s*:|\\"digest\\"\s*:/.test(body) ||
            body.includes("We couldn’t load stays just now.") ||
            body.includes("Please try again in a moment.")
          )
            metric.failures++;
        } catch (error) {
          metric.failures++;
          if (
            error instanceof Error &&
            ["TimeoutError", "AbortError"].includes(error.name)
          )
            metric.timeouts++;
          else metric.transportErrors++;
        }
        metric.samples.push(performance.now() - requestStart);
        const remaining = deadline - performance.now();
        if (thinkMs && remaining > 0) await sleep(Math.min(thinkMs, remaining));
      }
    }),
  );
  const percentile = (values, fraction) =>
    Math.round(
      values[Math.max(0, Math.ceil(values.length * fraction) - 1)] ?? 0,
    );
  const routes = [...metrics].map(([path, metric]) => {
    metric.samples.sort((a, b) => a - b);
    return {
      path,
      requests: metric.samples.length,
      failures: metric.failures,
      timeouts: metric.timeouts,
      transportErrors: metric.transportErrors,
      statuses: metric.statuses,
      p50Ms: percentile(metric.samples, 0.5),
      p95Ms: percentile(metric.samples, 0.95),
      p99Ms: percentile(metric.samples, 0.99),
    };
  });
  const passed = routes.every(
    (route) =>
      route.requests > 0 && route.failures === 0 && route.p95Ms <= maxP95,
  );
  console.log(
    JSON.stringify(
      {
        users,
        authenticated: cookies.length > 0,
        durationSeconds: Math.round((performance.now() - started) / 1000),
        requestsPerSecond:
          Math.round(
            (routes.reduce((sum, route) => sum + route.requests, 0) /
              ((performance.now() - started) / 1000)) *
              100,
          ) / 100,
        maxP95Ms: maxP95,
        passed,
        routes,
      },
      null,
      2,
    ),
  );
  if (!passed) process.exitCode = 1;
}

main().catch(() => {
  // Do not echo configuration, cookie strings, URLs or response bodies on errors.
  console.error(
    "Load test configuration or execution failed. Check the documented inputs.",
  );
  process.exitCode = 1;
});
