"use client";

import React, { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { Check, Copy, WrapText } from "lucide-react";

function extractRawText(node: React.ReactNode): string {
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractRawText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractRawText(node.props.children);
  }
  return "";
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);

  const languageMatch = /language-([a-zA-Z0-9_+-]+)/.exec(className || "");
  const language = languageMatch?.[1] || "code";
  const rawCode = useMemo(
    () => extractRawText(children).replace(/\n$/, ""),
    [children],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <figure className="aether-code-card">
      <figcaption className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs text-slate-300">
        <span className="font-mono font-medium uppercase tracking-wider text-sky-300">
          {language}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWrap((prev) => !prev)}
            aria-pressed={wrap}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{wrap ? "Unwrap" : "Wrap"}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy code</span>
              </>
            )}
          </button>
        </div>
      </figcaption>
      <pre
        role="region"
        aria-label={`${language} code snippet`}
        tabIndex={0}
        className={wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre"}
      >
        <code className={className}>{children}</code>
      </pre>
    </figure>
  );
}

export const MarkdownRenderer = React.memo(function MarkdownRenderer({
  content,
}: {
  content: string;
}) {
  return (
    <div className="aether-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, [rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          pre({ children }) {
            const child = React.Children.only(children) as React.ReactElement<{
              className?: string;
              children?: React.ReactNode;
            }>;
            if (child && React.isValidElement(child)) {
              return (
                <CodeBlock className={child.props.className}>
                  {child.props.children}
                </CodeBlock>
              );
            }
            return <pre>{children}</pre>;
          },
          table({ children }) {
            return (
              <div className="my-3 overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                <table className="!my-0 !border-0">{children}</table>
              </div>
            );
          },
          a({ href, children }) {
            const safeHref =
              href && /^(https?:|mailto:|#)/i.test(href) ? href : undefined;
            return (
              <a
                href={safeHref}
                target={safeHref?.startsWith("http") ? "_blank" : undefined}
                rel={safeHref?.startsWith("http") ? "noopener noreferrer" : undefined}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
