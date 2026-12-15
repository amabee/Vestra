import {
  House,
  Compass,
  LibraryBig,
  Clapperboard,
  Tv,
  BookOpen,
  SlidersHorizontal,
  LayoutGrid,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import { useSettings } from "@/lib/queries";
import { preloadDestination } from "@/lib/navigation-preload";
import { MonoDock } from "@/vendor/shipbits/components/ui/mono-dock";
import { navigationSections } from "./nav-rail";
import { SidebarAniListAccount } from "./anilist-account";
import "./navigation-dock.css";

const destinations = [
  { icon: "home", Icon: House, label: "Home", to: "/" },
  { icon: "compass", Icon: Compass, label: "Discover", to: "/discover" },
  { icon: "camera", Icon: Clapperboard, label: "Films", to: "/films" },
  { icon: "image", Icon: Tv, label: "TV Shows", to: "/series" },
  { icon: "book", Icon: BookOpen, label: "Manga", to: "/manga" },
  { icon: "folder", Icon: LibraryBig, label: "Library", to: "/library" },
  {
    icon: "settings",
    Icon: SlidersHorizontal,
    label: "Settings",
    to: "/settings",
  },
  { icon: "work", Icon: LayoutGrid, label: "More" },
] as const;

export function NavigationDock() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { data: settings } = useSettings();
  const root = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
  const unpinned = settings?.appearance.unpinnedMenuItems ?? [];
  const [home, ...otherDestinations] = destinations;
  const tabs: [typeof home, ...(typeof otherDestinations)[number][]] = [
    home,
    ...otherDestinations.filter(
      (entry) =>
        !("to" in entry) || !unpinned.some((item) => item === entry.to),
    ),
  ];
  const moreItems = navigationSections.flatMap((section) =>
    [...section.items].filter(
      (item) => !tabs.some((entry) => "to" in entry && entry.to === item.to),
    ),
  );
  const withGlyph = ({ Icon, ...tab }: (typeof destinations)[number]) => ({
    ...tab,
    glyph: <Icon className="nova-dock-glyph" aria-hidden="true" />,
  });
  const selected =
    tabs.find((item) => "to" in item && item.to === pathname)?.icon ?? "";
  useEffect(() => {
    if (!expanded) return;
    root.current?.querySelector<HTMLElement>(".nova-dock-more a")?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setExpanded(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [expanded]);
  return (
    <nav
      ref={root}
      className="nova-dock"
      aria-label="Main navigation"
      onKeyDown={(event) => {
        if (event.key === "Escape" && expanded) {
          setExpanded(false);
          root.current
            ?.querySelector<HTMLElement>('[aria-label="More"]')
            ?.focus();
        }
      }}
    >
      {expanded && (
        <div className="nova-dock-more" aria-label="More destinations">
          {moreItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setExpanded(false)}
              onFocus={() => {
                if (settings?.appearance.navigationPreloading !== "disabled")
                  void preloadDestination(to).catch(() => undefined);
              }}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
          <SidebarAniListAccount />
        </div>
      )}
      <MonoDock
        tabs={[withGlyph(home), ...tabs.slice(1).map(withGlyph)]}
        width={Math.max(330, tabs.length * 62)}
        value={selected}
        reduceMotion={settings?.appearance.reducedMotion}
        onValueChange={(icon) => {
          const destination = destinations.find((entry) => entry.icon === icon);
          if (!destination || !("to" in destination)) {
            setExpanded((previous) => !previous);
            return;
          }
          setExpanded(false);
          void navigate(destination.to);
        }}
      />
    </nav>
  );
}
