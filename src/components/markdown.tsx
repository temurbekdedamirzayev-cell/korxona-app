import { Fragment } from "react";

/** Tiny, safe Markdown subset renderer (headings, bullets, bold) — no HTML injection. */
export function Markdown({ text }: { text: string }) {
  const inline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
    );
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) blocks.push(<ul key={blocks.length} className="my-1 list-disc space-y-1 pl-5">{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>);
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    const li = line.match(/^\s*[-*•]\s+(.*)$/) ?? line.match(/^\s*\d+\.\s+(.*)$/);
    if (li) list.push(li[1]!);
    else {
      flush();
      if (h) blocks.push(<p key={blocks.length} className={h[1]!.length <= 3 ? "mt-2 text-base font-semibold" : "mt-2 font-semibold"}>{inline(h[2]!)}</p>);
      else if (line) blocks.push(<p key={blocks.length}>{inline(line)}</p>);
    }
  }
  flush();
  return <div className="space-y-1.5 text-sm leading-relaxed">{blocks}</div>;
}
