import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const MAX_PREVIEW_CHARS = 300_000;

/**
 * Safe preview: raw HTML in the Markdown is not rendered, unsafe link
 * protocols are removed by react-markdown, and images are never fetched
 * (so previewing a file cannot make network requests).
 */
export default function MarkdownPreview({ markdown }: { markdown: string }) {
  const clipped = markdown.length > MAX_PREVIEW_CHARS;
  const shown = clipped ? markdown.slice(0, MAX_PREVIEW_CHARS) : markdown;
  return (
    <div className="md-preview">
      {clipped && (
        <p className="mb-4 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          The preview shows the first {MAX_PREVIEW_CHARS.toLocaleString()} characters to stay fast. The editor, copy and download use the full text.
        </p>
      )}
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          img: ({ alt }) => <em className="text-slate-500">[image{alt ? `: ${alt}` : ""}]</em>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow">
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {shown}
      </ReactMarkdown>
    </div>
  );
}
