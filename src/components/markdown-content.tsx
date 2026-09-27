"use client";

import React, { Component, ErrorInfo, ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackText: string;
  className?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class MarkdownErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("MarkdownContent rendering error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <p className={cn("whitespace-pre-wrap break-words leading-relaxed text-foreground/90", this.props.className)}>
          {this.props.fallbackText}
        </p>
      );
    }
    return this.props.children;
  }
}

function cleanDomProps<T extends object>(props: T): Record<string, unknown> {
  const copy = { ...props } as Record<string, unknown>;
  delete copy.node;
  return copy;
}

interface MarkdownContentProps {
  content: string;
  className?: string;
  isCompact?: boolean;
}

export function MarkdownContent({
  content,
  className,
  isCompact = false,
}: MarkdownContentProps) {
  if (!content || typeof content !== "string" || !content.trim()) {
    return null;
  }

  return (
    <MarkdownErrorBoundary fallbackText={content} className={className}>
      <div
        className={cn(
          "prose prose-stone dark:prose-invert max-w-none break-words",
          isCompact ? "text-[14px] leading-relaxed" : "text-[15px] leading-relaxed",
          className
        )}
      >
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            h1: (props) => (
              <h1
                className={cn(
                  "font-bold tracking-tight text-foreground first:mt-0",
                  isCompact ? "text-lg sm:text-xl mt-3 mb-1.5" : "text-xl sm:text-2xl mt-4 mb-2"
                )}
                {...cleanDomProps(props)}
              />
            ),
            h2: (props) => (
              <h2
                className={cn(
                  "font-bold tracking-tight text-foreground first:mt-0",
                  isCompact ? "text-base sm:text-lg mt-2.5 mb-1.5" : "text-lg sm:text-xl mt-3 mb-2"
                )}
                {...cleanDomProps(props)}
              />
            ),
            h3: (props) => (
              <h3
                className={cn(
                  "font-semibold text-foreground first:mt-0",
                  isCompact ? "text-sm sm:text-base mt-2 mb-1" : "text-base sm:text-lg mt-3 mb-1.5"
                )}
                {...cleanDomProps(props)}
              />
            ),
            p: (props) => (
              <p
                className={cn(
                  "text-foreground/90 leading-relaxed",
                  isCompact ? "my-1" : "my-2"
                )}
                {...cleanDomProps(props)}
              />
            ),
            blockquote: (props) => (
              <blockquote
                className="border-l-4 border-rose-500/60 bg-rose-500/5 pl-4 pr-3 py-2 rounded-r-lg my-2.5 italic text-foreground/80 font-serif"
                {...cleanDomProps(props)}
              />
            ),
            ul: (props) => (
              <ul className="list-disc list-inside space-y-1 my-1.5 pl-2 text-foreground/90" {...cleanDomProps(props)} />
            ),
            ol: (props) => (
              <ol className="list-decimal list-inside space-y-1 my-1.5 pl-2 text-foreground/90" {...cleanDomProps(props)} />
            ),
            li: (props) => (
              <li className="text-foreground/90" {...cleanDomProps(props)} />
            ),
            hr: (props) => (
              <hr className="my-3 border-border/60" {...cleanDomProps(props)} />
            ),
            strong: (props) => (
              <strong className="font-semibold text-foreground" {...cleanDomProps(props)} />
            ),
            em: (props) => (
              <em className="italic text-foreground/95" {...cleanDomProps(props)} />
            ),
            del: (props) => (
              <del className="line-through text-muted-foreground" {...cleanDomProps(props)} />
            ),
            a: (props) => (
              <a
                target="_blank"
                rel="noopener noreferrer"
                className="text-rose-400 hover:text-rose-300 underline underline-offset-4 font-medium transition-colors"
                {...cleanDomProps(props)}
              />
            ),
            code: ({ className: codeClassName, children, ...props }) => {
              const isBlock = /language-/.test(codeClassName || "");
              if (isBlock) {
                return (
                  <code
                    className={cn(
                      "block bg-muted/60 p-3 rounded-xl font-mono text-xs overflow-x-auto text-foreground my-2",
                      codeClassName
                    )}
                    {...cleanDomProps(props)}
                  >
                    {children}
                  </code>
                );
              }
              return (
                <code
                  className="bg-muted/70 px-1.5 py-0.5 rounded-md font-mono text-xs text-rose-300 border border-border/40"
                  {...cleanDomProps(props)}
                >
                  {children}
                </code>
              );
            },
            table: (props) => (
              <div className="overflow-x-auto my-3">
                <table className="min-w-full divide-y divide-border border border-border rounded-lg text-sm" {...cleanDomProps(props)} />
              </div>
            ),
            th: (props) => (
              <th className="px-3 py-2 bg-muted/50 text-left font-semibold text-foreground border-b border-border" {...cleanDomProps(props)} />
            ),
            td: (props) => (
              <td className="px-3 py-2 text-foreground/90 border-b border-border/50" {...cleanDomProps(props)} />
            ),
          }}
        >
          {content}
        </ReactMarkdown>
      </div>
    </MarkdownErrorBoundary>
  );
}
