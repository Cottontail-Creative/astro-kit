import { noindexHtml } from "./noindex-html.js";
export { noindexHtml } from "./noindex-html.js";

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
