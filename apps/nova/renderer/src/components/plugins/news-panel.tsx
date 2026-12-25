import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Newspaper } from "lucide-react";
import type { PluginPanel } from "@vestra/extension-host/plugin";
import { bridge } from "@/lib/bridge";

type Item = PluginPanel["items"][number];
function StoryImage({
  id,
  panelId,
  item,
  index,
}: {
  id: string;
  panelId: string;
  item: Item;
  index: number;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [brokenImage, setBrokenImage] = useState<string | null>(null);
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const preview = useQuery({
    queryKey: ["plugin-preview", id, panelId, item.id, item.url],
    queryFn: () => bridge.plugins.preview(id, panelId, item.id),
    enabled: visible,
    retry: 1,
    staleTime: 30 * 60000,
    gcTime: 5 * 60000,
  });
  return (
    <div
      ref={element}
      className={`relative isolate overflow-hidden bg-base-200 ${index === 0 ? "min-h-56 md:min-h-80" : "aspect-[16/9]"}`}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 flex flex-col justify-between bg-gradient-to-br from-primary/15 via-base-200 to-base-300 p-6 pt-20"
      >
        <div className="flex items-start justify-between text-primary/70">
          <Newspaper size={32} strokeWidth={1} />
          <span className="font-mono text-xs tracking-widest">
            VESTRA / PRESS
          </span>
        </div>
        <span className="self-end font-serif text-8xl leading-none text-base-content/15">
          {String(index + 1).padStart(2, "0")}
        </span>
        <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-base-content/60">
          {preview.isFetching ? "Loading story image" : "The latest in anime"}
        </span>
      </div>
      {preview.data && preview.data !== brokenImage && (
        <img
          src={preview.data}
          alt=""
          decoding="async"
          onError={() => setBrokenImage(preview.data ?? null)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 motion-reduce:transition-none group-hover:scale-[1.025] motion-reduce:group-hover:scale-100"
        />
      )}
      <span className="absolute left-4 top-4 rounded-full border border-base-content/10 bg-base-100/95 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-base-content">
        {index === 0 ? "In the spotlight" : item.badge || "News"}
      </span>
    </div>
  );
}

export function NewsPanel({
  id,
  panelId,
  items,
  onOpen,
}: {
  id: string;
  panelId: string;
  items: Item[];
  onOpen: (url: string) => void;
}) {
  return (
    <div className="mt-7">
      <div className="mb-4 flex items-center justify-between gap-4 border-b rule pb-3">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-base-content/65">
          The news desk
        </p>
        <span className="text-xs text-base-content/65">
          {items.length} stories · Latest first
        </span>
      </div>
      <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item, index) => (
          <li
            key={item.id}
            className={`group min-w-0 overflow-hidden rounded-2xl border rule bg-base-200/30 transition-colors duration-200 motion-reduce:transition-none hover:border-primary/50 ${index === 0 ? "md:col-span-2 xl:col-span-3" : ""}`}
          >
            <article
              className={`h-full ${index === 0 ? "grid md:grid-cols-2" : "flex flex-col"}`}
            >
              <StoryImage id={id} panelId={panelId} item={item} index={index} />
              <div
                className={`flex min-w-0 flex-1 flex-col ${index === 0 ? "justify-center p-6 lg:p-10" : "p-5"}`}
              >
                <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-wider text-base-content/65">
                  <span className="text-primary">{item.badge || "News"}</span>
                  {item.publishedAt && (
                    <time dateTime={item.publishedAt}>
                      {new Date(item.publishedAt).toLocaleDateString(
                        undefined,
                        { month: "short", day: "numeric", year: "numeric" },
                      )}
                    </time>
                  )}
                </div>
                <h3
                  className={`font-serif leading-tight text-base-content [overflow-wrap:anywhere] ${index === 0 ? "text-3xl lg:text-4xl" : "text-2xl"}`}
                >
                  {item.title}
                </h3>
                {item.description && (
                  <p
                    className={`mt-3 leading-relaxed text-base-content/75 [overflow-wrap:anywhere] ${index === 0 ? "text-base" : "text-sm"}`}
                  >
                    {item.description}
                  </p>
                )}
                {item.url && (
                  <button
                    className="mt-5 inline-flex min-h-11 w-fit items-center gap-2 rounded-lg py-2 pr-3 text-sm font-medium text-base-content transition-colors hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                    onClick={() => onOpen(item.url!)}
                    aria-label={`Read story: ${item.title}`}
                  >
                    Read story <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
            </article>
          </li>
        ))}
      </ul>
      <p className="mt-6 border-t rule pt-4 text-xs leading-relaxed text-base-content/60">
        Story previews are provided by {items[0]?.badge || "their publishers"}.
        Full stories open on the publisher’s website.
      </p>
    </div>
  );
}
