"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Pause, Play, Search } from "lucide-react";

interface LogViewerProps {
  logs: string[];
  highlightedLine?: number | null;
}

export function LogViewer({ logs, highlightedLine }: LogViewerProps) {
  const [search, setSearch] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [paused, setPaused] = useState(false);
  const [copied, setCopied] = useState(false);
  const [frozenLogs, setFrozenLogs] = useState<string[]>(logs);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!paused) {
      setFrozenLogs(logs);
    }
  }, [logs, paused]);

  const activeLogs = paused ? frozenLogs : logs;

  const indexedLines = useMemo(() => {
    const query = search.trim().toLowerCase();
    const mapped = activeLogs.map((text, idx) => ({
      lineNumber: idx + 1,
      text,
    }));
    if (!query) return mapped;
    return mapped.filter((l) => l.text.toLowerCase().includes(query));
  }, [activeLogs, search]);

  useEffect(() => {
    if (autoScroll && !paused && !highlightedLine && viewportRef.current) {
      viewportRef.current.scrollTop = viewportRef.current.scrollHeight;
    }
  }, [indexedLines.length, autoScroll, paused, highlightedLine]);

  useEffect(() => {
    if (highlightedLine && lineRefs.current[highlightedLine]) {
      setAutoScroll(false);
      lineRefs.current[highlightedLine]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [highlightedLine]);

  const handleCopyAll = async () => {
    const text = activeLogs.join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const scrollToTop = () => {
    setAutoScroll(false);
    viewportRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const scrollToBottom = () => {
    if (viewportRef.current) {
      viewportRef.current.scrollTo({
        top: viewportRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  };

  return (
    <section
      aria-labelledby="logs-heading"
      className="flex flex-col overflow-hidden rounded border border-border bg-surface"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-surface-muted px-4 py-2.5">
        <div className="flex items-center gap-3">
          <h2 id="logs-heading" className="text-[15px] font-semibold text-fg">
            Build logs
          </h2>
          <span className="font-mono text-xs tabular-nums text-fg-muted">
            {activeLogs.length} lines
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-fg-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search build logs"
              placeholder="Search logs..."
              className="h-8 w-44 rounded border border-border bg-surface pl-8 pr-2.5 font-mono text-xs text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent sm:w-52"
            />
          </div>

          {search.trim() && (
            <span className="font-mono text-xs tabular-nums text-accent">
              {indexedLines.length} match{indexedLines.length === 1 ? "" : "es"}
            </span>
          )}

          <button
            type="button"
            onClick={scrollToTop}
            className="h-8 rounded border border-border bg-surface px-2.5 text-xs font-medium text-fg transition-colors hover:bg-surface-muted"
          >
            Top
          </button>
          <button
            type="button"
            onClick={scrollToBottom}
            className="h-8 rounded border border-border bg-surface px-2.5 text-xs font-medium text-fg transition-colors hover:bg-surface-muted"
          >
            Bottom
          </button>
          <button
            type="button"
            aria-pressed={autoScroll}
            onClick={() => setAutoScroll((v) => !v)}
            className={`h-8 rounded border px-2.5 text-xs font-medium transition-colors ${
              autoScroll
                ? "border-accent bg-accent-soft text-accent-soft-fg"
                : "border-border bg-surface text-fg hover:bg-surface-muted"
            }`}
          >
            Auto-scroll: {autoScroll ? "On" : "Off"}
          </button>
          <button
            type="button"
            aria-pressed={paused}
            onClick={() => setPaused((v) => !v)}
            className={`inline-flex h-8 items-center gap-1 rounded border px-2.5 text-xs font-medium transition-colors ${
              paused
                ? "border-building bg-building-soft text-building-soft-fg"
                : "border-border bg-surface text-fg hover:bg-surface-muted"
            }`}
          >
            {paused ? (
              <>
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3" aria-hidden="true" />
                <span>Pause</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleCopyAll}
            className="inline-flex h-8 items-center gap-1 rounded border border-border bg-surface px-2.5 text-xs font-medium text-fg transition-colors hover:bg-surface-muted"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-ready" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Text-only log viewport */}
      <div
        ref={viewportRef}
        role="log"
        aria-label="Build log output"
        className="h-[420px] overflow-auto bg-bg font-mono text-xs leading-5 text-fg"
      >
        {indexedLines.length === 0 ? (
          <div className="px-4 py-8 text-center text-fg-muted">
            {search.trim() ? "No log lines match your search." : "No log output captured yet."}
          </div>
        ) : (
          <div className="min-w-max py-2">
            {indexedLines.map(({ lineNumber, text }) => {
              const isHighlighted = highlightedLine === lineNumber;
              return (
                <div
                  key={lineNumber}
                  ref={(el) => {
                    lineRefs.current[lineNumber] = el;
                  }}
                  className={`flex gap-4 px-4 py-0.5 ${
                    isHighlighted
                      ? "border-l-2 border-failed bg-failed-soft text-failed-soft-fg"
                      : "hover:bg-surface-muted"
                  }`}
                >
                  <span className="w-8 shrink-0 select-none text-right tabular-nums text-fg-muted">
                    {lineNumber}
                  </span>
                  <span className="whitespace-pre">{text}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
