import { parse } from "parse5";

const directive = '<meta name="robots" content="noindex, nofollow">';

/** @param {import("parse5").DefaultTreeAdapterMap["parentNode"]} parent @param {string} tag */
function element(parent, tag) {
  return parent.childNodes
    .filter((node) => "tagName" in node)
    .find((node) => node.tagName === tag);
}

/**
 * Insert into the real HTML head without reserializing the rest of the snapshot.
 * @param {string} html
 * @returns {string}
 */
export function noindexHtml(html) {
  const document = parse(html, { sourceCodeLocationInfo: true });
  const root = element(document, "html");
  const head = root && element(root, "head");
  if (!head) throw new Error("Could not find the parsed HTML head.");
  const alreadyProtected = head.childNodes.some((node) => {
    if (!("tagName" in node) || node.tagName !== "meta") return false;
    const name = node.attrs
      .find((attr) => attr.name === "name")
      ?.value.toLowerCase();
    const directives =
      node.attrs
        .find((attr) => attr.name === "content")
        ?.value.toLowerCase()
        .split(/[\s,]+/) ?? [];
    return (
      name === "robots" &&
      directives.includes("noindex") &&
      directives.includes("nofollow")
    );
  });
  if (alreadyProtected) return html;

  const explicitHeadEnd = head.sourceCodeLocation?.startTag?.endOffset;
  if (explicitHeadEnd !== undefined) {
    return (
      html.slice(0, explicitHeadEnd) + directive + html.slice(explicitHeadEnd)
    );
  }

  // For an omitted head, wrap its parser-identified children rather than placing
  // a new empty head before existing title/meta elements.
  const locations = head.childNodes.flatMap((node) =>
    node.sourceCodeLocation ? [node.sourceCodeLocation] : [],
  );
  const doctype = document.childNodes.find(
    (node) => node.nodeName === "#documentType",
  );
  const start =
    locations[0]?.startOffset ??
    root?.sourceCodeLocation?.startTag?.endOffset ??
    doctype?.sourceCodeLocation?.endOffset ??
    0;
  const end = locations.at(-1)?.endOffset ?? start;
  return (
    html.slice(0, start) +
    "<head>" +
    directive +
    html.slice(start, end) +
    "</head>" +
    html.slice(end)
  );
}
