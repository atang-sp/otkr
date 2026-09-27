"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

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
  return (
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
          h1: ({ ...props }) => (
            <h1
              className="text-xl sm:text-2xl font-bold tracking-tight text-foreground mt-4 mb-2 first:mt-0"
              {...props}
            />
          ),
          h2: ({ ...props }) => (
            <h2
              className="text-lg sm:text-xl font-bold tracking-tight text-foreground mt-3 mb-2 first:mt-0"
              {...props}
            />
          ),
          h3: ({ ...props }) => (
            <h3
              className="text-base sm:text-lg font-semibold text-foreground mt-3 mb-1.5 first:mt-0"
              {...props}
            />
          ),
          p: ({ ...props }) => (
            <p className="text-foreground/90 my-2 leading-relaxed" {...props} />
          ),
          blockquote: ({ ...props }) => (
            <blockquote
              className="border-l-4 border-rose-500/60 bg-rose-500/5 pl-4 pr-3 py-2 rounded-r-lg my-3 italic text-foreground/80 font-serif"
              {...props}
            />
          ),
          ul: ({ ...props }) => (
            <ul className="list-disc list-inside space-y-1 my-2 pl-2 text-foreground/90" {...props} />
          ),
          ol: ({ ...props }) => (
            <ol className="list-decimal list-inside space-y-1 my-2 pl-2 text-foreground/90" {...props} />
          ),
          li: ({ ...props }) => (
            <li className="text-foreground/90" {...props} />
          ),
          hr: ({ ...props }) => (
            <hr className="my-4 border-border/60" {...props} />
          ),
          strong: ({ ...props }) => (
            <strong className="font-semibold text-foreground" {...props} />
          ),
          em: ({ ...props }) => (
            <em className="italic text-foreground/95" {...props} />
          ),
          del: ({ ...props }) => (
            <del className="line-through text-muted-foreground" {...props} />
          ),
          a: ({ ...props }) => (
            <a
              target="_blank"
              rel="noopener noreferrer"
              className="text-rose-400 hover:text-rose-300 underline underline-offset-4 font-medium transition-colors"
              {...props}
            />
          ),
          code: ({ className, children, ...props }) => {
            const isBlock = /language-/.test(className || "");
            if (isBlock) {
              return (
                <code
                  className={cn(
                    "block bg-muted/60 p-3 rounded-xl font-mono text-xs overflow-x-auto text-foreground my-2",
                    className
                  )}
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return (
              <code
                className="bg-muted/70 px-1.5 py-0.5 rounded-md font-mono text-xs text-rose-300 border border-border/40"
                {...props}
              >
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
