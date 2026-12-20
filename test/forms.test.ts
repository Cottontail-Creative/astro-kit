import { expect, test } from "vitest";
import {
  resolveForm,
  claimTurnstileScript,
  type FormsConfig,
} from "../forms/index.ts";

const config: FormsConfig = {
  endpoint: "https://forms.example.com/api/",
  site: "example",
  turnstileSiteKey: "1x00000000000000000000AA",
};
const page = new URL(
  "https://example.com/contact/?source=footer&form=old#anchor",
);

test("constructs the Worker action and default redirect fields", () => {
  expect(resolveForm({ name: "contact" }, config, page)).toEqual({
    action: "https://forms.example.com/api/example/contact",
    redirect: "/thanks",
    errorRedirect: "/contact/?source=footer&form=error",
    turnstileSiteKey: config.turnstileSiteKey,
  });
});

test("encodes site/form keys as individual URL segments", () => {
  expect(
    resolveForm({ name: "contact us" }, { ...config, site: "site/key" }, page)
      .action,
  ).toBe("https://forms.example.com/api/site%2Fkey/contact%20us");
  expect(() => resolveForm({ name: ".." }, config, page)).toThrow(
    "dot segment",
  );
  expect(() => resolveForm({ name: "" }, config, page)).toThrow("form");
});

test("redirect overrides preserve local navigation and explicit external origins for Worker validation", () => {
  expect(
    resolveForm(
      {
        name: "contact",
        redirect: "../thanks#sent",
        errorRedirect: "https://allowed.example/error",
      },
      config,
      page,
    ),
  ).toMatchObject({
    redirect: "/thanks#sent",
    errorRedirect: "https://allowed.example/error",
  });
});

test("missing configuration and malformed endpoint/key fail with actionable errors", () => {
  expect(() => resolveForm({ name: "contact" }, undefined, page)).toThrow(
    "forms.config.ts",
  );
  expect(() =>
    resolveForm({ name: "contact" }, { ...config, turnstileSiteKey: "" }, page),
  ).toThrow("turnstileSiteKey");
  expect(() =>
    resolveForm({ name: "contact" }, { ...config, site: "" }, page),
  ).toThrow("site");
  for (const endpoint of [
    "javascript:alert(1)",
    "https://example.com/?query=1",
    "https://example.com/#hash",
    "https://user:pass@example.com/",
  ]) {
    expect(() =>
      resolveForm({ name: "contact" }, { ...config, endpoint }, page),
    ).toThrow("endpoint");
  }
  expect(() =>
    resolveForm(
      { name: "contact", redirect: "javascript:alert(1)" },
      config,
      page,
    ),
  ).toThrow("redirects");
});

test("Turnstile script is claimed once per request and independently on subsequent pages", () => {
  const firstPage = {};
  const secondPage = {};
  expect(claimTurnstileScript(firstPage)).toBe(true);
  expect(claimTurnstileScript(firstPage)).toBe(false);
  expect(claimTurnstileScript(secondPage)).toBe(true);
  expect(claimTurnstileScript(firstPage)).toBe(false);
});
