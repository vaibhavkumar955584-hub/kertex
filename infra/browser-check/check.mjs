#!/usr/bin/env node
// Standalone Playwright preview verification script for Kertex.
// Usage: node infra/browser-check/check.mjs --url <previewUrl> [--timeout-ms 30000] [--slow-ms 8000] [--spa-route /about]
//
// Always emits a single JSON object to stdout matching BrowserCheckRunner / BrowserCheckResult:
// { status, blockingErrors, warnings, durationMs, checkedAt, summary }

const SECRET_PATTERNS = [
  { regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, replacement: "***REDACTED:PRIVATE_KEY***" },
  { regex: /\bOPENAI_API_KEY\s*=\s*\S+/g, replacement: "OPENAI_API_KEY=***REDACTED***" },
  { regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}/g, replacement: "***REDACTED:SECRET_KEY***" },
  { regex: /\bAKIA[0-9A-Z]{16}\b/g, replacement: "***REDACTED:AWS_KEY***" },
  { regex: /Bearer\s+[A-Za-z0-9._\-]{12,}/gi, replacement: "Bearer ***REDACTED***" },
];

function maskSecrets(value) {
  if (typeof value !== "string") return "";
  let out = value;
  for (const { regex, replacement } of SECRET_PATTERNS) {
    out = out.replace(regex, replacement);
  }
  return out;
}

function parseArgs(argv) {
  const args = {
    url: process.env.PREVIEW_URL || "",
    timeoutMs: Number(process.env.CHECK_TIMEOUT_MS || 30000),
    slowMs: Number(process.env.CHECK_SLOW_MS || 8000),
    spaRoute: process.env.CHECK_SPA_ROUTE || "/about",
  };
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === "--url" && next) { args.url = next; i++; }
    else if (key === "--timeout-ms" && next) { args.timeoutMs = Number(next); i++; }
    else if (key === "--slow-ms" && next) { args.slowMs = Number(next); i++; }
    else if (key === "--spa-route" && next) { args.spaRoute = next; i++; }
  }
  return args;
}

function emit(result, exitCode) {
  const payload = {
    status: result.status,
    blockingErrors: (result.blockingErrors || []).map(maskSecrets),
    warnings: (result.warnings || []).map(maskSecrets),
    durationMs: Math.max(0, Math.round(result.durationMs || 0)),
    checkedAt: new Date().toISOString(),
    summary: maskSecrets(result.summary || ""),
  };
  process.stdout.write(JSON.stringify(payload) + "\n");
  process.exit(exitCode);
}

function isSameOrigin(targetUrl, baseOrigin) {
  try {
    return new URL(targetUrl).origin === baseOrigin;
  } catch {
    return false;
  }
}

async function main() {
  const startedAt = Date.now();
  const args = parseArgs(process.argv);

  if (!args.url || !/^https?:\/\//i.test(args.url)) {
    emit({
      status: "CHECKER_ERROR",
      blockingErrors: ["Invalid or missing preview URL (must start with http:// or https://)."],
      warnings: [],
      durationMs: Date.now() - startedAt,
      summary: "Browser check could not start due to an invalid preview URL.",
    }, 2);
  }

  let baseUrl;
  try {
    baseUrl = new URL(args.url);
  } catch {
    emit({
      status: "CHECKER_ERROR",
      blockingErrors: ["Malformed preview URL."],
      warnings: [],
      durationMs: Date.now() - startedAt,
      summary: "Browser check could not parse preview URL.",
    }, 2);
  }

  let timedOut = false;
  let browser = null;

  const timer = setTimeout(async () => {
    timedOut = true;
    try {
      if (browser) await browser.close();
    } catch {
      // ignore close errors during timeout
    }
    emit({
      status: "CHECKER_TIMEOUT",
      blockingErrors: [`Browser verification timed out after ${args.timeoutMs}ms.`],
      warnings: [],
      durationMs: Date.now() - startedAt,
      summary: `Browser check timed out after ${args.timeoutMs}ms.`,
    }, 124);
  }, Math.max(1000, args.timeoutMs));

  try {
    let playwright;
    try {
      playwright = await import("playwright");
    } catch (err) {
      clearTimeout(timer);
      emit({
        status: "CHECKER_ERROR",
        blockingErrors: [`Playwright is not available: ${err?.message || err}`],
        warnings: [],
        durationMs: Date.now() - startedAt,
        summary: "Browser checker runtime (Playwright) is not installed.",
      }, 1);
    }

    browser = await playwright.chromium.launch({ headless: true });
    const context = await browser.newContext({ ignoreHTTPSErrors: false });
    const page = await context.newPage();

    const blockingErrors = [];
    const warnings = [];
    const missingAssets = [];
    const wrongBasePathAssets = [];
    const jsErrors = [];
    const externalWarnUrls = new Set();

    const hasSubpathBase = baseUrl.pathname && baseUrl.pathname !== "/";

    page.on("pageerror", (err) => {
      jsErrors.push(`Uncaught JS error: ${err?.message || String(err)}`);
    });

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        // Avoid duplicating external warning failures already tracked below
        const isExternalNoise = [...externalWarnUrls].some((u) => text.includes(u));
        if (!isExternalNoise) {
          jsErrors.push(`Console error: ${text}`);
        }
      }
    });

    page.on("response", (res) => {
      const status = res.status();
      if (status < 400) return;

      const req = res.request();
      const resourceUrl = res.url();
      const resourceType = req.resourceType();
      const sameOrigin = isSameOrigin(resourceUrl, baseUrl.origin);

      // Ignore missing favicon noise
      if (/\/favicon\.ico(\?|$)/i.test(resourceUrl)) {
        warnings.push(`Missing favicon (${status}): ${resourceUrl}`);
        return;
      }

      // External API / font requests are non-blocking warnings
      if (!sameOrigin || resourceType === "font" || resourceType === "fetch" || resourceType === "xhr") {
        externalWarnUrls.add(resourceUrl);
        warnings.push(`Non-blocking ${sameOrigin ? resourceType : "external"} request failed (${status}): ${resourceUrl}`);
        return;
      }

      // Same-origin critical asset failure
      if (resourceType === "script" || resourceType === "stylesheet" || resourceType === "image") {
        let pathname = "";
        try { pathname = new URL(resourceUrl).pathname; } catch { pathname = resourceUrl; }
        if (hasSubpathBase && !pathname.startsWith(baseUrl.pathname)) {
          wrongBasePathAssets.push(`Wrong base path (${status}): ${pathname} (expected prefix ${baseUrl.pathname})`);
        } else {
          missingAssets.push(`Missing ${resourceType} (${status}): ${resourceUrl}`);
        }
      }
    });

    page.on("requestfailed", (req) => {
      const resourceUrl = req.url();
      const resourceType = req.resourceType();
      const reason = req.failure()?.errorText || "request failed";
      const sameOrigin = isSameOrigin(resourceUrl, baseUrl.origin);

      if (!sameOrigin || resourceType === "font" || resourceType === "fetch" || resourceType === "xhr") {
        externalWarnUrls.add(resourceUrl);
        warnings.push(`Non-blocking ${sameOrigin ? resourceType : "external"} request failed (${reason}): ${resourceUrl}`);
      } else if (resourceType === "script" || resourceType === "stylesheet" || resourceType === "image") {
        missingAssets.push(`Failed ${resourceType} (${reason}): ${resourceUrl}`);
      }
    });

    const navStart = Date.now();
    await page.goto(args.url, { waitUntil: "load", timeout: Math.max(1000, args.timeoutMs) });
    // Allow client JS to hydrate / render
    await page.waitForTimeout(800);
    const loadDurationMs = Date.now() - navStart;

    // 1. Blank page check
    const pageMetrics = await page.evaluate(() => {
      const bodyText = (document.body?.innerText || "").trim();
      const rootEl = document.querySelector("#root, #app, #__next");
      const rootHtmlLen = rootEl ? rootEl.innerHTML.trim().length : -1;
      const visualCount = document.querySelectorAll("img, svg, canvas, video, main, section").length;
      const rootAbsAssets = [...document.querySelectorAll("script[src], link[rel='stylesheet'][href]")]
        .map((el) => el.getAttribute("src") || el.getAttribute("href") || "")
        .filter((v) => v.startsWith("/") && !v.startsWith("//"));
      return { bodyTextLen: bodyText.length, rootHtmlLen, visualCount, rootAbsAssets };
    });

    let status = "PASSED";

    if (wrongBasePathAssets.length > 0) {
      status = "FAILED_WRONG_BASE_PATH";
      blockingErrors.push(...wrongBasePathAssets);
    }

    if (missingAssets.length > 0) {
      if (status === "PASSED") status = "FAILED_MISSING_ASSETS";
      blockingErrors.push(...missingAssets);
    }

    if (jsErrors.length > 0) {
      if (status === "PASSED") status = "FAILED_JS_ERRORS";
      blockingErrors.push(...jsErrors);
    }

    if (pageMetrics.bodyTextLen === 0 && pageMetrics.visualCount === 0) {
      status = "FAILED_BLANK_PAGE";
      blockingErrors.push("Rendered page is blank (empty body text and no visible elements).");
    }

    // 2. Slow page check
    if (loadDurationMs > args.slowMs) {
      if (status === "PASSED") status = "FAILED_SLOW_PAGE";
      blockingErrors.push(`Page load was too slow: ${loadDurationMs}ms (limit: ${args.slowMs}ms).`);
    }

    // 3. SPA inner-route refresh check
    if (args.spaRoute) {
      try {
        const spaUrl = new URL(args.spaRoute.startsWith("/") ? args.spaRoute : `/${args.spaRoute}`, baseUrl.origin);
        const spaRes = await page.goto(spaUrl.toString(), {
          waitUntil: "domcontentloaded",
          timeout: Math.max(1000, Math.min(10000, args.timeoutMs)),
        });
        const spaStatus = spaRes ? spaRes.status() : 0;
        if (spaStatus >= 400) {
          if (status === "PASSED") status = "FAILED_SPA_REFRESH";
          blockingErrors.push(`SPA inner-route refresh failed for ${spaUrl.pathname}: HTTP ${spaStatus}.`);
        }
      } catch (err) {
        warnings.push(`SPA refresh check could not complete for ${args.spaRoute}: ${err?.message || err}`);
      }
    }

    await browser.close();
    browser = null;
    clearTimeout(timer);

    if (timedOut) return;

    const totalMs = Date.now() - startedAt;
    const summary = status === "PASSED"
      ? (warnings.length > 0
          ? `Browser check passed in ${totalMs}ms with ${warnings.length} non-blocking warning(s).`
          : `Browser check passed cleanly in ${totalMs}ms.`)
      : `Browser check failed (${status}): ${blockingErrors[0] || "see blocking errors"}.`;

    emit({
      status,
      blockingErrors,
      warnings,
      durationMs: totalMs,
      summary,
    }, status === "PASSED" ? 0 : 1);
  } catch (err) {
    clearTimeout(timer);
    try {
      if (browser) await browser.close();
    } catch {
      // ignore close errors
    }
    if (timedOut) return;
    emit({
      status: "CHECKER_ERROR",
      blockingErrors: [`Browser checker crashed: ${err?.message || String(err)}`],
      warnings: [],
      durationMs: Date.now() - startedAt,
      summary: "Browser check encountered an unexpected error.",
    }, 1);
  }
}

main();
