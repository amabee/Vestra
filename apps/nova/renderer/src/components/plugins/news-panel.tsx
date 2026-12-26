import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Newspaper } from "lucide-react";
import type { PluginPanel } from "@vestra/extension-host/plugin";
import { bridge } from "@/lib/bridge";
import { PublishedDate } from "./plugin-panel-view";

type Item = PluginPanel["items"][number];

/** Each picture is a lookup on the publisher's site, so wait until it is near. */
function StoryImage({
  id,
  panelId,
  item,
}: {
  id: string;
  panelId: string;
  item: Item;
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
    <div ref={element} className="news-picture">
      <Newspaper size={36} strokeWidth={1.25} aria-hidden="true" />
      {preview.data && preview.data !== brokenImage && (
        <img
          src={preview.data}
          alt=""
          decoding="async"
          onError={() => setBrokenImage(preview.data ?? null)}
        />
      )}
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
  // One publisher for the whole list is said once, below it.
  const publishers = new Set(items.map((item) => item.badge));
  const only = publishers.size === 1 ? items[0]?.badge : undefined;
  return (
    <>
      <ul className="news-grid">
        {items.map((item) => (
          <li key={item.id}>
            <article>
              <StoryImage id={id} panelId={panelId} item={item} />
              <div className="news-copy">
                <h3>
                  {item.url ? (
                    <button
                      type="button"
                      aria-label={`Read story: ${item.title}`}
                      onClick={() => onOpen(item.url!)}
                    >
                      {item.title}
                    </button>
                  ) : (
                    item.title
                  )}
                </h3>
                {item.description && <p>{item.description}</p>}
                {(item.publishedAt || (!only && item.badge)) && (
                  <div className="plugin-meta">
                    {!only && item.badge && <span>{item.badge}</span>}
                    {item.publishedAt && (
                      <PublishedDate value={item.publishedAt} />
                    )}
                  </div>
                )}
              </div>
            </article>
          </li>
        ))}
      </ul>
      <p className="ui-hint">
        Previews come from {only ?? "their publishers"}. Stories open in your
        browser.
      </p>
    </>
  );
}
