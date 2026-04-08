import { marked } from "marked";
import DOMPurify from "dompurify";

// Configure marked: no H1 (reserved for node title), GFM tables
marked.use({
  breaks: false,
  gfm: true,
});

export function renderMarkdown(source: string): string {
  const raw = marked.parse(source, { async: false }) as string;
  return DOMPurify.sanitize(raw, {
    ALLOWED_TAGS: [
      "h2", "h3", "h4", "p", "br", "strong", "em", "code", "pre",
      "ul", "ol", "li", "blockquote", "a", "hr", "table", "thead",
      "tbody", "tr", "th", "td",
    ],
    ALLOWED_ATTR: ["href", "target", "rel"],
  });
}
