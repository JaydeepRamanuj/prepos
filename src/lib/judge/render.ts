import "server-only";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype"; // no allowDangerousHtml: raw HTML in markdown is dropped
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeStringify from "rehype-stringify";

const schema = {
  ...defaultSchema,
  tagNames: (defaultSchema.tagNames ?? []).filter((t) => t !== "img"), // no remote images / tracking pixels
  protocols: { ...defaultSchema.protocols, href: ["http", "https"] },
};

// Sanitize the untrusted tree BEFORE highlighting; Shiki's output is our own code.
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSanitize, schema)
  .use(rehypePrettyCode, {
    theme: { light: "github-light", dark: "github-dark-dimmed" },
    keepBackground: false,
    defaultLang: { block: "txt", inline: "plaintext" },
    bypassInlineCode: true,
  })
  .use(rehypeStringify);

/** Model markdown → sanitized HTML. Never feed the result raw model output. */
export async function renderSafe(md: string): Promise<string> {
  if (!md.trim()) return "";
  return String(await processor.process(md));
}
