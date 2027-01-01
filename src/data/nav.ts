export interface NavItem {
  href: string;
  label: string;
  key: string;
}

export const nav: NavItem[] = [
  { href: "/", label: "Games", key: "home" },
  { href: "/build-log", label: "Build Log", key: "build-log" },
  { href: "/about", label: "About", key: "about" },
];
