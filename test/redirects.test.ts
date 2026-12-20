import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, expect, test } from "vitest";
import {
  loadRedirects,
  parseRedirects,
  validateRedirects,
} from "@cottontail/astro-kit/redirects";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});
async function csvFile(csv: string) {
  const directory = await mkdtemp(join(tmpdir(), "astro-kit-redirects-"));
  directories.push(directory);
  const path = join(directory, "redirects.csv");
  await writeFile(path, csv);
  return path;
}

test("two-column rows use 301 and false for every CSV flag", () => {
  expect(parseRedirects("example.com/old,https://example.com/new")).toEqual([
    {
      source: "example.com/old",
      target: "https://example.com/new",
      status: 301,
      preserveQueryString: false,
      includeSubdomains: false,
      subpathMatching: false,
      preservePathSuffix: false,
    },
  ]);
});

test("parses BOM, CRLF, quoted commas, blank lines, and omitted columns", () => {
  const records = parseRedirects(
    '\ufeff"example.com/old,a","https://example.com/new,a",302,,TRUE\r\n\r\nexample.com/old-b,https://example.com/new-b,,TRUE,FALSE,TRUE,TRUE\r\n',
  );
  expect(records).toHaveLength(2);
  expect(records[0]).toMatchObject({
    source: "example.com/old,a",
    target: "https://example.com/new,a",
    status: 302,
    includeSubdomains: true,
  });
  expect(records[1]).toMatchObject({
    status: 301,
    preserveQueryString: true,
    subpathMatching: true,
    preservePathSuffix: true,
  });
  expect(parseRedirects("\n\r\n")).toEqual([]);
});

test.each([301, 302, 307, 308])("supports status %s", (status) => {
  expect(
    parseRedirects(`example.com/old,https://example.com/new,${status}`)[0]
      .status,
  ).toBe(status);
});

test.each([
  ["source,target", "source"],
  ["example.com/old", "columns"],
  ["example.com/old,https://example.com/new,301,,,,,extra", "columns"],
  ["https://example.com/old,https://example.com/new", "source"],
  ["example.com,https://example.com/new", "source"],
  ["/old,https://example.com/new", "source"],
  ["example.com/old?a=1,https://example.com/new", "source"],
  ["example.com/old#section,https://example.com/new", "source"],
  ["user:pass@example.com/old,https://example.com/new", "credentials"],
  ["example.com:443/old,https://example.com/new", "port"],
  ["example.com/[slug],https://example.com/new", "brackets"],
  ["example.com/old,/new", "absolute"],
  ["example.com/old,javascript:alert(1)", "target"],
  ["example.com/old,https://user:pass@example.com/new", "credentials"],
  ["example.com/old,https://example.com/new,200", "status"],
  ["example.com/old,https://example.com/new,301,true", "boolean"],
  ["example.com/old,https://example.com/new,301,1", "boolean"],
  ["example.com/old,https://example.com/new?fixed=1,301,TRUE", "query"],
  ["example.com/old,https://example.com/old", "same URL"],
  ['"example.com/old\npath",https://example.com/new', "source"],
])("rejects invalid row %s", (csv, reason) => {
  expect(() => parseRedirects(csv)).toThrow(reason);
});

test("rejects malformed CSV quoting and duplicate normalized source URLs", () => {
  expect(() =>
    parseRedirects('"example.com/old,https://example.com/new'),
  ).toThrow();
  expect(() =>
    parseRedirects(
      "example.com/old,https://example.com/new\nEXAMPLE.COM/old,https://example.com/other",
    ),
  ).toThrow(/line 2.*duplicate/);
});

test("file validator returns flags while Astro conversion retains exact paths, target queries, and statuses", async () => {
  const path = await csvFile(
    "example.com/old,https://example.com/new?fixed=1,308,FALSE,TRUE,TRUE,TRUE",
  );
  expect(validateRedirects(path)[0]).toMatchObject({
    includeSubdomains: true,
    subpathMatching: true,
    preservePathSuffix: true,
  });
  expect(loadRedirects(pathToFileURL(path))).toEqual({
    "/old": { destination: "https://example.com/new?fixed=1", status: 308 },
  });
});

test("identical host aliases merge but conflicting host-stripped paths fail", async () => {
  const same = await csvFile(
    "example.com/old,https://example.com/new\nwww.example.com/old,https://example.com/new",
  );
  expect(Object.keys(loadRedirects(same))).toEqual(["/old"]);
  const conflicting = await csvFile(
    "example.com/old,https://example.com/new\nother.example/old,https://other.example/different",
  );
  expect(() => loadRedirects(conflicting)).toThrow("conflicting redirects");
});

test("empty files give an empty map and missing files fail", async () => {
  const path = await csvFile("");
  expect(validateRedirects(path)).toEqual([]);
  expect(loadRedirects(path)).toEqual({});
  expect(() => loadRedirects(`${path}.missing`)).toThrow();
});

test("default path loads redirects.csv from the caller's working directory without a package build", async () => {
  const path = await csvFile("example.com/old,https://example.com/new");
  const moduleUrl = new URL("../redirects/index.ts", import.meta.url).href;
  const result = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { loadRedirects, validateRedirects } from ${JSON.stringify(moduleUrl)}; console.log(JSON.stringify({map: loadRedirects(), count: validateRedirects().length}));`,
    ],
    { cwd: join(path, ".."), encoding: "utf8" },
  );
  expect(JSON.parse(result)).toEqual({
    map: { "/old": { destination: "https://example.com/new", status: 301 } },
    count: 1,
  });
});
