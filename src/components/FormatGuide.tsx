import { CATEGORIES, FORMATS, NOT_YET } from "../engine/registry";
import { cn } from "../utils/cn";

export const CATEGORY_STYLE: Record<string, string> = {
  Documents: "bg-sky-500/15 text-sky-300 border-sky-400/20",
  Spreadsheets: "bg-emerald-500/15 text-emerald-300 border-emerald-400/20",
  Presentations: "bg-orange-500/15 text-orange-300 border-orange-400/20",
  "Developer files": "bg-violet-500/15 text-violet-300 border-violet-400/20",
  "E-books": "bg-rose-500/15 text-rose-300 border-rose-400/20",
  Emails: "bg-amber-500/15 text-amber-300 border-amber-400/20",
  Subtitles: "bg-teal-500/15 text-teal-300 border-teal-400/20",
};

export default function FormatGuide() {
  return (
    <section id="formats" className="mx-auto max-w-6xl px-5 py-16">
      <h2 className="text-2xl font-bold text-white sm:text-3xl">Supported formats</h2>
      <p className="mt-2 max-w-2xl text-slate-400">
        Only formats whose converters are implemented and tested are listed here.
      </p>
      <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {CATEGORIES.map((cat) => {
          const list = FORMATS.filter((f) => f.category === cat);
          return (
            <div key={cat} className="rounded-2xl border border-white/5 bg-white/[0.03] p-5">
              <h3 className="text-sm font-semibold text-white">{cat}</h3>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {list.map((f) => (
                  <span key={f.ext} title={f.label} className={cn("rounded-md border px-2 py-0.5 font-mono text-xs", CATEGORY_STYLE[cat])}>
                    .{f.ext}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <h3 className="mt-12 text-lg font-semibold text-white">Not available yet</h3>
      <p className="mt-1 text-sm text-slate-500">
        These are recognised so AnyMD can tell you why they can’t be converted, rather than producing made-up output.
      </p>
      <ul className="mt-4 divide-y divide-white/5 rounded-2xl border border-white/5 bg-white/[0.02] text-sm">
        {NOT_YET.map((n) => (
          <li key={n.exts} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:gap-6">
            <span className="w-full shrink-0 font-mono text-xs text-slate-300 sm:w-72">{n.exts}</span>
            <span className="text-slate-400">{n.why}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
