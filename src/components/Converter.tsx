import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConversionError } from "../engine/errors";
import { baseName, getExtension } from "../engine/format";
import { convertFile } from "../engine/manager";
import { buildZip, combineMarkdown, downloadBlob, downloadText, safeFileName } from "../engine/output";
import { ACCEPT, CATEGORIES, FORMATS, findFormat } from "../engine/registry";
import { LIMITS } from "../engine/types";
import { cn } from "../utils/cn";
import { CATEGORY_STYLE } from "./FormatGuide";
import MarkdownPreview from "./MarkdownPreview";

type Status = "pending" | "converting" | "done" | "error";

interface Item {
  id: number;
  file: File;
  name: string;
  ext: string;
  size: number;
  status: Status;
  markdown: string;
  original: string;
  notes: string[];
  error: string;
  truncated: boolean;
  full: boolean;
}

let nextId = 1;
const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));

function formatSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

function Badge({ ext }: { ext: string }) {
  const cat = findFormat(ext)?.category;
  return (
    <span
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border font-mono text-[10px] font-bold uppercase",
        cat ? CATEGORY_STYLE[cat] : "border-white/10 bg-white/5 text-slate-400",
      )}
    >
      {ext.slice(0, 4) || "?"}
    </span>
  );
}

function StatusPill({ item }: { item: Item }) {
  const map: Record<Status, [string, string]> = {
    pending: ["Waiting", "bg-slate-500/15 text-slate-300"],
    converting: ["Converting…", "bg-indigo-500/15 text-indigo-300"],
    done: ["Converted", "bg-emerald-500/15 text-emerald-300"],
    error: ["Failed", "bg-red-500/15 text-red-300"],
  };
  const [label, cls] = map[item.status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium", cls)}>
      {item.status === "converting" && <span className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-indigo-300 border-t-transparent" />}
      {item.status === "done" && "✓"}
      {item.status === "error" && "✕"}
      {label}
    </span>
  );
}

const btn = "rounded-lg border border-white/10 px-3 py-1.5 text-sm text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";
const btnPrimary = "rounded-lg bg-gradient-to-r from-violet-500 to-indigo-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40";

export default function Converter() {
  const [items, setItems] = useState<Item[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [tab, setTab] = useState<"preview" | "edit">("preview");
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);

  const patch = useCallback((id: number, change: Partial<Item>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...change } : i)));
  }, []);

  // Sequential queue: one file at a time, yielding to the UI between files.
  useEffect(() => {
    if (items.some((i) => i.status === "converting")) return;
    const next = items.find((i) => i.status === "pending");
    if (!next) return;
    patch(next.id, { status: "converting" });
    (async () => {
      await yieldToUi();
      try {
        const bytes = new Uint8Array(await next.file.arrayBuffer());
        const r = await convertFile({ name: next.name, bytes }, { fullTables: next.full });
        patch(next.id, { status: "done", markdown: r.markdown, original: r.markdown, notes: r.notes, truncated: !!r.truncated, error: "" });
      } catch (e) {
        const msg = e instanceof ConversionError ? e.message : "Unable to convert this file. It may be corrupted or unsupported.";
        patch(next.id, { status: "error", error: msg, markdown: "", original: "", notes: [] });
      }
    })();
  }, [items, patch]);

  const addFiles = useCallback((list: FileList | File[]) => {
    const files = Array.from(list);
    if (!files.length) return;
    setItems((prev) => {
      const room = LIMITS.maxFiles - prev.length;
      const accepted = files.slice(0, Math.max(room, 0));
      if (files.length > accepted.length) setMessage(`Only ${LIMITS.maxFiles} files can be added at once. ${files.length - accepted.length} file(s) were skipped.`);
      else setMessage("");
      const added: Item[] = accepted.map((file) => {
        const name = baseName(file.name);
        return {
          id: nextId++,
          file,
          name,
          ext: getExtension(name),
          size: file.size,
          status: "pending",
          markdown: "",
          original: "",
          notes: [],
          error: "",
          truncated: false,
          full: false,
        };
      });
      if (added.length) setSelectedId((cur) => cur ?? added[0].id);
      return [...prev, ...added];
    });
  }, []);

  const remove = (id: number) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelectedId((cur) => (cur === id ? null : cur));
  };

  const selected = items.find((i) => i.id === selectedId) ?? null;
  const stats = useMemo(() => {
    const done = items.filter((i) => i.status === "done").length;
    const failed = items.filter((i) => i.status === "error").length;
    return { total: items.length, done, failed, pending: items.length - done - failed };
  }, [items]);
  const doneItems = items.filter((i) => i.status === "done");

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setMessage("Copy was blocked by the browser. Select the text in the editor and copy it manually.");
    }
  };

  const downloadAll = async () => {
    const blob = await buildZip(doneItems.map((i) => ({ name: i.name, markdown: i.markdown })));
    downloadBlob(blob, "anymd-markdown.zip");
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const edited = selected && selected.markdown !== selected.original;

  return (
    <section id="convert" className="mx-auto max-w-6xl px-5 pb-8">
      {/* Drop zone */}
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepth.current++;
          setDragging(true);
        }}
        onDragLeave={() => {
          if (--dragDepth.current <= 0) setDragging(false);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
        className={cn(
          "rounded-2xl border-2 border-dashed p-8 text-center transition",
          dragging ? "border-indigo-400 bg-indigo-500/10" : "border-white/15 bg-white/[0.03]",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/15 text-2xl text-indigo-300">⬆</div>
        <p className="text-lg font-semibold text-white">Drop files here to convert them to Markdown</p>
        <p className="mt-1 text-sm text-slate-400">
          or{" "}
          <button onClick={() => inputRef.current?.click()} className="font-semibold text-indigo-300 underline-offset-2 hover:underline">
            browse files
          </button>
          . Up to {LIMITS.maxFiles} files, {LIMITS.maxFileBytes / 1024 / 1024} MB each.
        </p>
        <p className="mt-3 text-xs text-slate-500">🔒 Everything runs locally on your device. Your files are never uploaded.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-500">
          {CATEGORIES.map((c) => (
            <span key={c}>
              <b className="font-medium text-slate-400">{c}:</b>{" "}
              {FORMATS.filter((f) => f.category === c)
                .map((f) => f.ext)
                .slice(0, 6)
                .join(", ")}
              {FORMATS.filter((f) => f.category === c).length > 6 ? "…" : ""}
            </span>
          ))}
          <a href="#formats" className="text-indigo-300 hover:underline">
            full list
          </a>
        </div>
      </div>

      {message && (
        <p role="status" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          {message}
        </p>
      )}

      {items.length === 0 ? (
        <p className="mt-6 text-center text-sm text-slate-500">No files yet. Add a document, spreadsheet, presentation, code or data file to begin.</p>
      ) : (
        <>
          {/* Batch toolbar */}
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-sm">
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <span>
                Total <b className="text-white">{stats.total}</b>
              </span>
              <span className="text-emerald-300">
                Converted <b>{stats.done}</b>
              </span>
              <span className="text-red-300">
                Failed <b>{stats.failed}</b>
              </span>
              <span className="text-slate-400">
                Pending <b>{stats.pending}</b>
              </span>
            </div>
            <div className="ml-auto flex flex-wrap gap-2">
              <button className={btnPrimary} disabled={!doneItems.length} onClick={downloadAll}>
                Download all (.zip)
              </button>
              <button
                className={btn}
                disabled={doneItems.length < 2}
                title="Merges the converted files into one document, with a labelled section for each"
                onClick={() => downloadText(combineMarkdown(doneItems.map((i) => ({ name: i.name, markdown: i.markdown }))), "combined.md")}
              >
                Combine into one .md
              </button>
              <button
                className={btn}
                onClick={() => {
                  setItems([]);
                  setSelectedId(null);
                  setMessage("");
                }}
              >
                Clear all
              </button>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10" aria-label="Batch progress">
              <div
                className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all"
                style={{ width: `${stats.total ? ((stats.done + stats.failed) / stats.total) * 100 : 0}%` }}
              />
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            {/* File list */}
            <ul className="space-y-2 lg:max-h-[640px] lg:overflow-y-auto lg:pr-1">
              {items.map((i) => (
                <li
                  key={i.id}
                  className={cn(
                    "rounded-xl border bg-white/[0.03] p-3 transition",
                    selectedId === i.id ? "border-indigo-400/60 bg-indigo-500/10" : "border-white/10 hover:border-white/20",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <Badge ext={i.ext} />
                    <button className="min-w-0 flex-1 text-left" onClick={() => setSelectedId(i.id)}>
                      <div className="truncate text-sm font-medium text-white" title={i.name}>
                        {i.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {i.ext ? `.${i.ext}` : "no extension"} · {formatSize(i.size)}
                      </div>
                      <div className="mt-1.5">
                        <StatusPill item={i} />
                      </div>
                    </button>
                    <button aria-label={`Remove ${i.name}`} title="Remove" className="rounded-md px-2 py-1 text-slate-500 hover:bg-white/10 hover:text-white" onClick={() => remove(i.id)}>
                      ✕
                    </button>
                  </div>
                  {i.status === "error" && (
                    <div className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-200">
                      {i.error}
                      {findFormat(i.ext) && (
                        <button className="ml-2 font-semibold underline" onClick={() => patch(i.id, { status: "pending", error: "" })}>
                          Retry
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>

            {/* Result panel */}
            <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-900">
              {!selected ? (
                <div className="flex h-full min-h-64 items-center justify-center p-8 text-sm text-slate-500">Select a file to see its Markdown.</div>
              ) : selected.status !== "done" ? (
                <div className="flex h-full min-h-64 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-slate-400">
                  <StatusPill item={selected} />
                  <p>{selected.status === "error" ? selected.error : selected.status === "converting" ? "Converting this file…" : "Waiting in the queue…"}</p>
                </div>
              ) : (
                <div className="flex h-full flex-col">
                  <div className="flex flex-wrap items-center gap-2 border-b border-white/10 p-3">
                    <div className="mr-auto min-w-0">
                      <div className="truncate text-sm font-semibold text-white">{safeFileName(selected.name)}</div>
                      <div className="text-xs text-slate-500">
                        {selected.markdown.length.toLocaleString()} characters{edited ? " · edited" : ""}
                      </div>
                    </div>
                    <div className="flex rounded-lg border border-white/10 p-0.5 text-sm">
                      {(["preview", "edit"] as const).map((t) => (
                        <button key={t} onClick={() => setTab(t)} className={cn("rounded-md px-3 py-1 capitalize", tab === t ? "bg-indigo-500 text-white" : "text-slate-400 hover:text-white")}>
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 border-b border-white/10 p-3">
                    <button className={btnPrimary} onClick={() => downloadText(selected.markdown, safeFileName(selected.name))}>
                      Download .md
                    </button>
                    <button className={btn} onClick={() => copy(selected.markdown)}>
                      {copied ? "Copied ✓" : "Copy Markdown"}
                    </button>
                    <button className={btn} disabled={!edited} onClick={() => patch(selected.id, { markdown: selected.original })}>
                      Reset edits
                    </button>
                    <button className={btn} onClick={() => patch(selected.id, { markdown: "" })} disabled={!selected.markdown}>
                      Clear output
                    </button>
                    <button
                      className={btn}
                      title="Discard this result and convert the original file again"
                      onClick={() => patch(selected.id, { status: "pending", markdown: "", original: "" })}
                    >
                      Reconvert
                    </button>
                  </div>
                  {(selected.notes.length > 0 || selected.truncated) && (
                    <div className="space-y-1 border-b border-white/10 bg-white/[0.02] px-4 py-3 text-xs text-slate-400">
                      {selected.notes.map((n, k) => (
                        <p key={k}>ℹ {n}</p>
                      ))}
                      {selected.truncated && (
                        <button className={cn(btn, "mt-1")} onClick={() => patch(selected.id, { status: "pending", full: true })}>
                          Convert all rows
                        </button>
                      )}
                    </div>
                  )}
                  <div className="min-h-[320px] flex-1 overflow-auto p-4 lg:max-h-[520px]">
                    {tab === "edit" ? (
                      <textarea
                        value={selected.markdown}
                        onChange={(e) => patch(selected.id, { markdown: e.target.value })}
                        spellCheck={false}
                        aria-label="Markdown editor"
                        className="h-[440px] w-full resize-y rounded-lg border border-white/10 bg-slate-950 p-3 font-mono text-sm text-slate-200 outline-none focus:border-indigo-400/60"
                      />
                    ) : selected.markdown ? (
                      <MarkdownPreview markdown={selected.markdown} />
                    ) : (
                      <p className="text-sm text-slate-500">The output is empty. Use “Reset edits” to restore the converted Markdown.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
