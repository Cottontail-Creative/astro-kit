/** Default export of the site's root forms.config.ts. Contains public values only. */
export interface FormsConfig {
  endpoint: string;
  site: string;
  turnstileSiteKey: string;
}

export interface FormProps {
  name: string;
  redirect?: string;
  errorRedirect?: string;
  class?: string;
  id?: string;
}

function pathSegment(value: string, label: string): string {
  if (!value?.trim() || value === "." || value === "..") {
    throw new Error(
      `Form requires a nonempty ${label} key (not a dot segment).`,
    );
  }
  return encodeURIComponent(value);
}

function redirectTarget(value: string, page: URL): string {
  const url = new URL(value, page);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
    throw new Error(
      "Form redirects must use HTTP(S) URLs or relative paths without credentials.",
    );
  }
  // Local paths let the Worker resolve against the submission's allowed Origin,
  // including previews. The Worker must enforce its origin allowlist itself.
  return url.origin === page.origin
    ? url.pathname + url.search + url.hash
    : url.href;
}

export function resolveForm(
  props: FormProps,
  config: FormsConfig | undefined,
  page: URL,
) {
  if (!config)
    throw new Error(
      "Form requires a default export in the site's forms.config.ts.",
    );
  const endpoint = new URL(config.endpoint);
  if (
    !/^https?:$/.test(endpoint.protocol) ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.username ||
    endpoint.password
  ) {
    throw new Error(
      "FormsConfig.endpoint must be an HTTP(S) URL without query, fragment, or credentials.",
    );
  }
  if (!config.turnstileSiteKey?.trim())
    throw new Error("FormsConfig.turnstileSiteKey is required.");
  const errorPage = new URL(page);
  errorPage.searchParams.set("form", "error");
  errorPage.hash = "";
  return {
    action: `${endpoint.href.replace(/\/+$/, "")}/${pathSegment(config.site, "site")}/${pathSegment(props.name, "form")}`,
    redirect: redirectTarget(props.redirect ?? "/thanks", page),
    errorRedirect: redirectTarget(props.errorRedirect ?? errorPage.href, page),
    turnstileSiteKey: config.turnstileSiteKey,
  };
}

// Request-local identity avoids both duplicate scripts and build-wide flags that
// could accidentally suppress the script on later or concurrently rendered pages.
const scriptRequests = new WeakSet<object>();
export function claimTurnstileScript(locals: object): boolean {
  if (scriptRequests.has(locals)) return false;
  scriptRequests.add(locals);
  return true;
}
