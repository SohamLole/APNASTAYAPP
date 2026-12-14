# Latency and capacity validation

One hundred registered users, active sessions, and simultaneous requests are different workloads. This runbook targets 100 active sessions, each navigating and waiting one second between requests. It does not certify 100 simultaneous writes or include browser asset rendering.

## Hosting configuration

If you deploy to Netlify with Neon, select a function region close to your database under **Cloud compute ? Functions ? Region** and redeploy. See [Netlify region configuration](https://docs.netlify.com/build/functions/configuration/).

Keep `DATABASE_URL` on the pooled endpoint and `DATABASE_URL_UNPOOLED` on the direct endpoint for migrations. Start evaluation with `DB_POOL_MAX=5` connections per application instance; this is a tuning starting point, not a capacity guarantee. Multiple function instances multiply connections. Observe pool waits, database CPU, active queries, and error rates before raising it. See [Neon serverless connection pooling](https://neon.com/docs/guides/serverless-connection-pooling).

If first requests after inactivity are slow, inspect Neon compute suspension and function cold starts. Where the account supports it and the operating budget allows it, evaluate disabling database scale-to-zero and configure compute autoscaling with a bounded maximum. These are operator settings and have not been changed by this repository. See [Neon connection errors and suspend behavior](https://neon.com/docs/connect/connection-errors).

Private portal responses remain uncached between requests. React's request-scoped cache shares session/grant and tenant-scope reads within a Server Component render; subsequent requests still recheck the database. Property creation uses batched inserts. These changes reduce duplicate work without relying on stale permissions or inventory.

## Repeatable load test

Use a production build on a staging deployment with production-like data and compute. Do not run large tests against the live site while residents are working. The script only sends GET requests; it does not create records or sign users in. Session creation, writes, emails, file uploads and realtime connections need separate staging scenarios before declaring the full application ready.

PowerShell example for public navigation:

```powershell
$env:LOAD_TEST_URL = 'https://staging.example.invalid'
$env:LOAD_TEST_PATHS = '/,/pg,/login'
$env:LOAD_TEST_SECONDS = '60'
$env:LOAD_TEST_USERS = '10'
npm.cmd run test:load
```

Repeat at 25, 50 and 100 users, and run a final 10-minute soak with `LOAD_TEST_SECONDS=600`. Default think time is 1000 ms per user after each request. Target p95 full-response time below 2000 ms and zero HTTP/transport/render errors for every tested route. Override the target with `LOAD_TEST_MAX_P95_MS` if needed. First run after idle measures startup behavior; repeat for steady state. Also measure Core Web Vitals and browser interactions separately.

For authenticated tests, put an array of cookie-header strings for separate staging accounts in an ignored file such as `.local/load-sessions.json`. Set `LOAD_TEST_SESSIONS_FILE` to that path and `LOAD_TEST_PATHS` to routes those accounts can access, e.g. `/tenant,/tenant/payments`. Provide at least as many distinct valid sessions as virtual users. Run each role separately, then validate a representative mixture; public navigation alone does not establish portal capacity. Never commit session files. Redirects to login count as failures.

The JSON report includes per-route request counts, status codes, failures, and p50/p95/p99 full-response latency, plus aggregate throughput. It exits nonzero when a route is untested, has errors, or exceeds the p95 target. Watch database CPU, pool waits and host errors during the run. Passing the target is evidence for that exact workload and infrastructure, not a universal user-capacity claim.
