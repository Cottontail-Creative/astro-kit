import { expect, test } from "vitest";
import { parseRedirects } from "../redirects/index.ts";
import { workersRedirects } from "../internal/workers-redirects.js";

function convert(csv: string, site = "https://example.com") {
  return workersRedirects(parseRedirects(csv), site).map(
    ({ source, target, status }) => `${source} ${target} ${status}`,
  );
}

test("maps normalized apex/www to paths, preserves external URLs, status, query and fragment", () => {
  expect(
    convert(
      [
        "www.example.com/b,https://EXAMPLE.COM/new?fixed=1#here,308,FALSE",
        "EXAMPLE.COM/a,https://www.example.com/new,,TRUE",
        "example.com/c,https://external.example:8443/path#part,302,TRUE",
      ].join("\n"),
      "https://www.example.com/base/",
    ),
  ).toEqual([
    "/a /new 301",
    "/b /new?fixed=1#here 308",
    "/c https://external.example:8443/path#part 302",
  ]);
});

test.each(["", ",301", ",301,", ",301,,,,"])(
  "omitted/empty query flag maps an ordinary redirect: %s",
  (columns) => {
    expect(
      convert(`example.com/old,https://example.com/new${columns}`),
    ).toEqual(["/old /new 301"]);
  },
);

test.each([301, 302, 307, 308])("preserves CSV status %s", (status) => {
  expect(
    convert(`example.com/old,https://example.com/new,${status},TRUE`),
  ).toEqual([`/old /new ${status}`]);
});

test("emits only a splat for directory suffix mapping, with query/fragment after suffix", () => {
  expect(
    convert(
      "example.com/old/,https://example.com/new/?fixed=1#part,307,FALSE,FALSE,TRUE,TRUE",
    ),
  ).toEqual(["/old/* /new/:splat?fixed=1#part 307"]);
  expect(
    convert(
      "example.com/old/,https://external.example/new/,301,TRUE,FALSE,TRUE,TRUE",
    ),
  ).toEqual(["/old/* https://external.example/new/:splat 301"]);
});

test("subpath without suffix covers the bare source and slash children; specificity precedes CSV order", () => {
  const rows = [
    "example.com/old,https://example.com/new,,TRUE,FALSE,TRUE,FALSE",
    "example.com/old/deep/,https://example.com/deeper/,,TRUE,FALSE,TRUE,TRUE",
    "example.com/exact,https://example.com/new,,TRUE",
  ];
  const expected = [
    "/exact /new 301",
    "/old /new 301",
    "/old/deep/* /deeper/:splat 301",
    "/old/* /new 301",
  ];
  expect(convert(rows.join("\n"))).toEqual(expected);
  expect(convert(rows.reverse().join("\n"))).toEqual(expected);
});

test("suffix flag is inert without subpath matching", () => {
  expect(
    convert("example.com/old,https://example.com/new,,TRUE,FALSE,FALSE,TRUE"),
  ).toEqual(["/old /new 301"]);
});

test("suffix preservation on bare paths emits an exact rule and segment-bounded splat", () => {
  expect(
    convert("example.com/old,https://example.com/new,,TRUE,FALSE,TRUE,TRUE"),
  ).toEqual(["/old /new 301", "/old/* /new/:splat 301"]);
});

test("empty CSV needs no site and produces no rules", () => {
  expect(workersRedirects([], undefined)).toEqual([]);
});

test.each([
  ["outside.example/old,https://example.com/new,,TRUE", "source host"],
  ["blog.example.com/old,https://example.com/new,,TRUE", "source host"],
  ["example.com/old,https://example.com/new,,TRUE,TRUE", "include_subdomains"],
  [
    "example.com/old,https://example.com/new,301,FALSE",
    "preserve_query_string=FALSE",
  ],
  [
    "example.com/old,https://external.example/new?,301,FALSE",
    "preserve_query_string=FALSE",
  ],
  ["example.com/old*,https://example.com/new,,TRUE", "literal *"],
  ["example.com/:id,https://example.com/new,,TRUE", "placeholder"],
  ["example.com/old,https://example.com/:splat,,TRUE", "placeholder"],
  ["example.com/old,https://example.com/new?q=:value,301,FALSE", "placeholder"],
  ["example.com/old,https://example.com/new#x:foo,,TRUE", "placeholder"],
  ["example.com//old,https://example.com/new,,TRUE", "starting with //"],
  ["example.com/old,https://example.com//new,,TRUE", "starting with //"],
  ["example.com/old,https://example.com:8443/new,,TRUE", "target port"],
  ["example.com/old,https://www.example.com/old,,TRUE", "redirect loop"],
  [
    "example.com/old,https://example.com/old?fixed=1,301,FALSE",
    "redirect loop",
  ],
  [
    "example.com/old/,https://example.com/old/new/,,TRUE,FALSE,TRUE,TRUE",
    "redirect loop",
  ],
  [
    "example.com/old,https://example.com/new/,,TRUE,FALSE,TRUE,TRUE",
    "matching trailing-slash",
  ],
  [
    "example.com/old/,https://example.com/new,,TRUE,FALSE,TRUE,TRUE",
    "matching trailing-slash",
  ],
])("rejects unrepresentable record %s", (row, reason) => {
  expect(() => convert(row)).toThrow(reason);
  expect(() => convert(row)).toThrow(/redirects\.csv record 1 \(/);
});

test("query conflict is rejected even for directly supplied records", () => {
  const records = parseRedirects(
    "example.com/old,https://example.com/new?fixed=1,301,FALSE",
  );
  records[0].preserveQueryString = true;
  expect(() => workersRedirects(records, "https://example.com")).toThrow(
    /record 1.*query conflicts/,
  );
});

test.each([
  undefined,
  "",
  "not a url",
  "ftp://example.com",
  "https://u:p@example.com",
  "https://example.com:8443",
])("rejects invalid site %s", (site) => {
  expect(() =>
    workersRedirects(
      parseRedirects("example.com/old,https://example.com/new,,TRUE"),
      site,
    ),
  ).toThrow(/site/);
});

test("rejects duplicate sources after alias normalization and generated splat collisions", () => {
  expect(() =>
    convert(
      "example.com/old,https://example.com/new,,TRUE\nwww.example.com/old,https://example.com/new,,TRUE",
    ),
  ).toThrow(/record 2.*duplicate Workers source.*record 1/);
  expect(() =>
    convert(
      "example.com/old,https://example.com/new,,TRUE,FALSE,TRUE\nexample.com/old/,https://example.com/new,,TRUE,FALSE,TRUE",
    ),
  ).toThrow(/record 2.*duplicate Workers source/);
});

test("accepts exactly 1,000 characters but rejects longer generated lines", () => {
  const target = "/" + "x".repeat(990);
  expect(
    convert(`example.com/old,https://example.com${target},,TRUE`)[0],
  ).toHaveLength(1000);
  expect(() =>
    convert(`example.com/old,https://example.com${target}x,,TRUE`),
  ).toThrow(/record 1.*1,000-character/);
});

test("accepts 2,000 static plus 100 dynamic rules, rejects each overflow with record attribution", () => {
  const exact = Array.from(
    { length: 2000 },
    (_, n) => `example.com/s${n},https://example.com/new,,TRUE`,
  );
  const dynamic = Array.from(
    { length: 100 },
    (_, n) =>
      `example.com/d${n}/,https://example.com/new/,,TRUE,FALSE,TRUE,TRUE`,
  );
  expect(convert([...exact, ...dynamic].join("\n"))).toHaveLength(2100);
  expect(() =>
    convert(
      [...exact, "example.com/extra,https://example.com/new,,TRUE"].join("\n"),
    ),
  ).toThrow(/record 2001.*2,000 static/);
  expect(() =>
    convert(
      [
        ...dynamic,
        "example.com/extra/,https://example.com/new/,,TRUE,FALSE,TRUE,TRUE",
      ].join("\n"),
    ),
  ).toThrow(/record 101.*100 dynamic/);
  expect(() =>
    convert(
      [
        ...exact,
        "example.com/extra,https://example.com/new,,TRUE,FALSE,TRUE",
      ].join("\n"),
    ),
  ).toThrow(/record 2001.*2,000 static/);
});
