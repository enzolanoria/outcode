/* global document, localStorage, parent, fetch, performance */
import console from "node:console";
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync, spawn } from "node:child_process";
import { createHash, X509Certificate, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright-core";
import pg from "pg";

const database = process.env.OUTCODE_TEST_DATABASE_URL;
const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
};
const programs = {
  javascript: [
    'const [n,t,...a]=require("fs").readFileSync(0,"utf8").trim().split(/\\s+/).map(Number);for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(a[i]+a[j]===t)console.log(i,j)',
    'console.log("oops")',
    "const =",
    "while(true){}",
    'console.log("é".repeat(9000))',
  ],
  python: [
    "n,t=map(int,input().split())\na=list(map(int,input().split()))\nfor i in range(n):\n for j in range(i+1,n):\n  if a[i]+a[j]==t: print(i,j)",
    'print("oops")',
    "if :",
    "while True: pass",
    'print("é"*9000)',
  ],
  cpp: [
    '#include <cstdio>\nint main(){int n,t,a[10];scanf("%d%d",&n,&t);for(int i=0;i<n;i++)scanf("%d",&a[i]);for(int i=0;i<n;i++)for(int j=i+1;j<n;j++)if(a[i]+a[j]==t)printf("%d %d\\n",i,j);}',
    '#include <cstdio>\nint main(){puts("oops");}',
    "int main( {",
    "int main(){volatile int x=1;while(x){}}",
    "#include <cstdio>\nint main(){for(int i=0;i<20000;i++)putchar(65);}",
  ],
};

test(
  "Phase 3B · HTTPS Chrome workbench and online role",
  { skip: !database || process.env.OUTCODE_BROWSER_TESTS !== "1", timeout: 300000 },
  async (t) => {
    const url = new URL(database);
    assert.equal(url.host, "127.0.0.1:5432");
    assert.equal(url.pathname, "/outcode_test");
    assert.equal(url.search, "");
    const db = new pg.Client({ connectionString: database });
    await db.connect();
    const id = randomUUID(),
      password = randomUUID() + "Aa!",
      email = id + "@example.test";
    const sql = (name) =>
      readFileSync(new URL("../../../infra/supabase/" + name + ".sql", import.meta.url), "utf8");
    let web,
      browser,
      proxy,
      roles = false;
    t.after(async () => {
      await browser?.close();
      web?.kill();
      proxy?.closeAllConnections();
      proxy?.close();
      if (web && web.exitCode === null)
        await Promise.race([new Promise((resolve) => web.once("exit", resolve)), delay(1500)]);
      await db.query("delete from rate_limit where key=$1", ["browser-check:" + id]);
      await db.query('delete from "user" where id=$1', [id]);
      if (roles) await db.query(sql("revoke-roles"));
      await db.end();
    });
    assert.equal((await db.query("select current_database() as db")).rows[0].db, "outcode_test");
    assert.equal(
      (
        await db.query(
          "select 1 from pg_roles where rolname in ('outcode_online_practice','outcode_lan_host')",
        )
      ).rowCount,
      0,
      "Requires isolated role fixtures",
    );
    await db.query(sql("roles"));
    roles = true;
    url.username = "outcode_online_practice";
    url.password = randomUUID().replaceAll("-", "");
    await db.query("ALTER ROLE outcode_online_practice PASSWORD '" + url.password + "'");
    await db.query(
      'insert into "user" (id,name,email,"emailVerified","createdAt","updatedAt") values ($1,$2,$3,false,now(),now())',
      [id, "Browser test", email],
    );
    await db.query(
      'insert into account (id,"accountId","providerId","userId",password,"createdAt","updatedAt") values ($1,$2,$3,$2,$4,now(),now())',
      [randomUUID(), id, "credential", await hashPassword(password)],
    );
    const stub = http.createServer(),
      port = await listen(stub);
    await new Promise((resolve) => stub.close(resolve));
    const pem = execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        "-",
        "-out",
        "-",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
      ],
      { stdio: ["ignore", "pipe", "ignore"] },
    );
    let unexpectedProbe = false;
    const runtimeRequests = [];
    proxy = https.createServer({ key: pem, cert: pem }, (req, res) => {
      if (req.url === "/probe") unexpectedProbe = true;
      const up = http.request(
        {
          hostname: "127.0.0.1",
          port,
          path: req.url,
          method: req.method,
          headers: {
            ...req.headers,
            "x-forwarded-proto": "https",
            "x-vercel-forwarded-for": "127.0.0.1",
          },
        },
        (r) => {
          if (/^\/(clang|pyodide)\//.test(req.url))
            runtimeRequests.push([req.url, r.headers["cache-control"]]);
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        },
      );
      up.on("error", () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      req.pipe(up);
    });
    const base = "https://127.0.0.1:" + (await listen(proxy));
    web = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
      {
        cwd: fileURLToPath(new URL("../", import.meta.url)),
        windowsHide: true,
        stdio: ["ignore", "ignore", "inherit"],
        env: {
          ...process.env,
          DATABASE_URL: url.href,
          DIRECT_URL: database,
          OUTCODE_DEPLOYMENT_MODE: "online_practice",
          BETTER_AUTH_URL: base,
          BETTER_AUTH_SECRET: randomUUID() + randomUUID(),
          AVATAR_STORAGE_DRIVER: "supabase",
          EXECUTION_ENGINE: "disabled",
          EXECUTION_PUBLIC_ENABLED: "false",
          NEXT_TELEMETRY_DISABLED: "1",
        },
      },
    );
    const spki = createHash("sha256")
      .update(new X509Certificate(pem).publicKey.export({ type: "spki", format: "der" }))
      .digest("base64");
    browser = await chromium.launch({
      args: ["--ignore-certificate-errors-spki-list=" + spki],
      channel: process.env.OUTCODE_CHROME_CHANNEL || "chrome",
      headless: true,
    });
    const ctx = await browser.newContext({
      baseURL: base,
      ignoreHTTPSErrors: true,
      reducedMotion: "reduce",
      viewport: { width: 1440, height: 900 },
    });
    const page = await ctx.newPage(),
      api = ctx.request;
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => console.error(e.message.slice(0, 250)));
    page.on("console", (m) => {
      if (m.type() === "error") console.error(m.text().slice(0, 200));
    });
    for (let i = 0; !(await api.get("/login")).ok(); i++) {
      assert.ok(i < 80 && web.exitCode === null);
      await delay(250);
    }
    const endpoint = "/api/practice/browser-check",
      payload = { problemSlug: "pair-signal", language: "javascript", publicPassed: 3 };
    const post = (data = payload, origin = base) =>
      api.post(endpoint, { headers: { origin }, data });
    assert.equal((await post()).status(), 401);
    assert.equal(
      (
        await api.post("/api/auth/sign-in/email", {
          headers: { origin: base },
          data: { email, password },
        })
      ).status(),
      200,
    );
    assert.equal((await post()).status(), 403);
    await db.query(
      'insert into player_profile ("userId",username,"displayName",avatar,language,"createdAt","updatedAt") values ($1,$2,$3,$4,$5,now(),now())',
      [id, "b" + id.slice(0, 8), "Browser test", "initials", "javascript"],
    );
    assert.equal((await post(payload, "https://invalid.invalid")).status(), 403);
    assert.equal((await post({ ...payload, publicTotal: 3 })).status(), 400);
    assert.equal((await post({ ...payload, publicPassed: 4 })).status(), 400);
    for (const path of ["/api/submissions", "/api/matches"])
      assert.equal((await api.post(path, { headers: { origin: base }, data: {} })).status(), 503);
    const submitted = [];

    page.on("request", (req) => {
      if (req.url().endsWith(endpoint)) submitted.push(req.postDataJSON());
    });
    const open = async () => {
      const response = await page.goto("/practice/pair-signal");
      assert.equal(response.status(), 200);
      const html = (await response.text()).replaceAll('\\"', '"');
      // The serialized workbench payload contains exactly three public samples.
      assert.equal((html.match(/"expectedOutput":/g) ?? []).length, 3);
      assert.equal((html.match(/"input":/g) ?? []).length, 3);
      assert.doesNotMatch(html, /"isHidden":true/);
      await page.locator(".monaco-editor").first().waitFor();
    };
    await open();
    assert.equal(runtimeRequests.length, 0);
    const theme = page.getByRole("button", { name: "Toggle color theme" });
    await theme.click();
    await page.locator('html[data-theme="light"]').waitFor();
    await theme.click();
    await page.locator('html[data-theme="dark"]').waitFor();
    const select = page.getByLabel("Programming language", { exact: true });
    async function run(code, expect, check = false) {
      const start = Date.now();
      await page
        .locator(".monaco-editor")
        .first()
        .click({ position: { x: 120, y: 23 }, timeout: 3000 });
      await page.keyboard.press("Control+a");
      await page.keyboard.insertText(code);
      await page.waitForFunction(
        () => document.querySelector(".monaco-editor .view-lines")?.innerText.length > 0,
      );
      const button = page.getByRole("button", { name: check ? "Check" : "Run", exact: true });
      await button.click();
      const panel = page.locator(".practice-results-panel");
      await panel
        .locator(".practice-result-card,.practice-error-banner")
        .first()
        .waitFor({ timeout: 85000 });
      if (check)
        await panel
          .getByText(/Check saved|not saved|Not saved|Could not finish/)
          .first()
          .waitFor({ timeout: 17000 });
      const text = await panel.innerText();
      console.log(await select.inputValue(), expect, Date.now() - start, text.slice(0, 26));
      assert.match(text.slice(0, 900), new RegExp(expect));
      return text;
    }
    const checkWire = async (name) =>
      page.evaluate(
        (name) =>
          performance
            .getEntriesByType("resource")
            .filter((r) => new URL(r.name).pathname.startsWith("/" + name + "/"))
            .reduce((n, r) => n + r.transferSize, 0),
        name,
      );
    for (const [lang, [good, bad, syntax, loop, flood]] of Object.entries(programs).reverse()) {
      await select.selectOption(lang);
      await page.locator(".practice-monaco-host[data-language=" + lang + "]").waitFor();
      const checked = await run(good, "Check saved", true);
      assert.match(checked, /3 \/ 3 passed/);
      assert.deepEqual(submitted.at(-1), { ...payload, language: lang });
      if (lang !== "javascript") {
        const name = lang === "cpp" ? "clang" : "pyodide";
        const cold = await checkWire(name);
        assert.ok(cold > 0);
        const count = runtimeRequests.length;
        await open();
        await select.selectOption(lang);
        await run(good, "Passed");
        const warm = await checkWire(name);
        console.log({
          name,
          cold,
          warm,
          count,
          current: runtimeRequests.length,
          headers: runtimeRequests.at(-1),
        });
        assert.equal(warm, 0);
        assert.equal(runtimeRequests.length, count);
      }
      await run(bad, "Wrong answer");
      await run(syntax, "Compile or syntax error");
      await run(loop, "Time limit exceeded");
      await run(flood, "Output limit exceeded");
      await run(good, "Passed");
    }
    assert.equal(
      runtimeRequests.every(([, header]) => header === "public, max-age=31536000, immutable"),
      true,
    );
    assert.equal(submitted.length, 3);
    await select.selectOption("javascript");
    const probe = await run(
      'return (async()=>{try{await fetch("' +
        base +
        '/probe")}catch{console.log(origin,typeof document,typeof localStorage,typeof window,typeof postMessage,typeof Worker)}})()',
      "Wrong answer",
    );
    assert.match(probe, /null undefined undefined undefined undefined undefined/);
    const handle = await page
      .locator('iframe[title="Isolated practice runner"][sandbox="allow-scripts"]')
      .elementHandle();
    const frame = await handle.contentFrame();
    assert.ok(frame);
    assert.deepEqual(
      await frame.evaluate(async (base) => {
        const blocked = [];
        for (const read of [
          () => document.cookie,
          () => localStorage,
          () => parent.document,
          () => fetch(base + "/probe"),
          () => fetch("https://invalid.invalid/probe"),
        ]) {
          try {
            await read();
            blocked.push(false);
          } catch {
            blocked.push(true);
          }
        }
        return blocked;
      }, base),
      [true, true, true, true, true],
    );
    assert.equal(unexpectedProbe, false);
    await run('console.error("é".repeat(9000))', "Output limit exceeded");
    await page.getByRole("tab", { name: "Test Cases" }).click();
    await page.getByRole("button", { name: "Custom Input" }).click();
    await page.locator("#practice-custom-stdin").fill("Cherry");
    assert.match(
      await run('console.log(require("fs").readFileSync(0,"utf8")+"123")', "Completed"),
      /Cherry123/,
    );
    assert.equal(submitted.length, 3);
    assert.equal(
      (
        await db.query(
          'select 1 from browser_practice_check where "userId"=$1 and "allPublicPassed" and "publicTotal"=3',
          [id],
        )
      ).rowCount,
      3,
    );
    assert.equal((await db.query('select 1 from submission where "userId"=$1', [id])).rowCount, 0);
    assert.equal(
      (await db.query('select 1 from match_participant where "userId"=$1', [id])).rowCount,
      0,
    );
    await page.getByRole("tab", { name: "Checks (3)" }).click();
    await page.getByText("Latest browser check", { exact: false }).waitFor();
    await page.goto("/practice");
    await page
      .getByText(/1 browser-checked/)
      .first()
      .waitFor();
    assert.match(await page.locator("body").innerText(), /0 \/ 119 verified/);
    await page.getByRole("tab", { name: /All problems/ }).click();
    await page.getByLabel("Filter by completion status").selectOption("browser_checked");
    await page.locator('[data-completion="browser_checked"]').first().waitFor();
    await page.goto("/dashboard");
    await page.getByText("119 problems · 0 solved", { exact: true }).waitFor();
    for (let i = 0; i < 21; i++) {
      const res = await post();
      if (res.status() === 429) {
        assert.ok(res.headers()["retry-after"]);
        break;
      }
      assert.ok(i < 20);
      assert.equal(res.status(), 200);
    }
  },
);
