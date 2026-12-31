"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav({ items }: { items: { href: string; label: string; count?: number }[] }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col">
      {items.map((i) => {
        const on = i.href === "/" ? path === "/" : path.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`flex min-h-10 shrink-0 items-center justify-between gap-3 rounded-md px-3 text-sm font-medium ${on ? "bg-tint text-leaf-dark" : "text-soft hover:bg-tint hover:text-ink"}`}>
            {i.label}
            {!!i.count && <span className="rounded-full bg-leaf px-2 py-0.5 text-xs font-semibold text-white tabular-nums">{i.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
