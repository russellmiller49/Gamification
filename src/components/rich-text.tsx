import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";

import { cn } from "@/lib/utils";

import "katex/dist/katex.min.css";

/**
 * Sanitized rich text for question stems, explanations, and story copy.
 * Markdown + LaTeX ($inline$ and $$block$$). Raw HTML is skipped entirely
 * (react-markdown never parses it into the tree), so creator content cannot
 * inject markup. KaTeX renders with throwOnError disabled — bad TeX shows
 * as source text instead of crashing the player.
 */
export function RichText({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  return (
    <div className={cn("space-y-2 [&_p]:leading-snug", className)}>
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false }]]}
        allowedElements={[
          "p",
          "em",
          "strong",
          "code",
          "pre",
          "ul",
          "ol",
          "li",
          "blockquote",
          "h1",
          "h2",
          "h3",
          "h4",
          "a",
          "br",
          "hr",
          "span",
          "div",
          "table",
          "thead",
          "tbody",
          "tr",
          "th",
          "td",
          "sub",
          "sup",
        ]}
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
