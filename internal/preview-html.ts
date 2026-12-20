const directive = '<meta name="robots" content="noindex, nofollow">';

/** Also covers HTML endpoints and pages that do not use the kit's Seo component. */
export function noindexHtml(html: string): string {
  if (
    /<head(?:\s[^>]*)?><meta name="robots" content="noindex, nofollow">/i.test(
      html,
    )
  )
    return html;
  if (/<head(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${directive}`);
  }
  if (/<html(?:\s[^>]*)?>/i.test(html)) {
    return html.replace(
      /<html(?:\s[^>]*)?>/i,
      (root) => `${root}<head>${directive}</head>`,
    );
  }
  return `<head>${directive}</head>${html}`;
}

export async function protectPreviewResponse(
  response: Response,
): Promise<Response> {
  if (
    !response.headers
      .get("content-type")
      ?.toLowerCase()
      .includes("text/html") ||
    !response.body
  ) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(noindexHtml(await response.text()), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
