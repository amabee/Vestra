import { useQuery } from "@tanstack/react-query";
import { bridge } from "@/lib/bridge";

/** A manga cover from its handle. Empty until it is there, or if it fails. */
export function CoverImage({ handle }: { handle: string }) {
  const { data } = useQuery({
    queryKey: ["manga-cover-image", handle],
    queryFn: () => bridge.manga.image(handle),
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    retry: false,
  });
  return data ? <img src={data} alt="" /> : null;
}
