"use client";

import Link from "next/link";
import Icon from "./Icon";

// TOPの左下に追従する丸ボタン（2026-12-17）。右だと右列カードの価格に重なるので左に置く。
// 以前はヒーローに横長ボタンを3つ並べていたが、スマホで商品一覧が2画面目まで押し下がっていたので、
// ヒーローからは外してここに移した。押された数は hub_click（placement: "fab"）で見る。
function track(href) {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", "hub_click", { category: href.split("/")[1], link_url: href, placement: "fab" });
}

export default function FloatingNav({ nextMonth }) {
  const items = [
    { href: "/ranking", icon: "crown", label: "人気", color: "#B8860B", border: "#D4A017" },
    nextMonth && {
      href: `/release/${nextMonth}`,
      icon: "calendar",
      label: `${Number(nextMonth.split("-")[1])}月新作`,
      color: "#6B5FB5",
      border: "#8B7EC8",
    },
    { href: "/series", icon: "layers", label: "シリーズ", color: "#D9534F", border: "#E8756D" },
  ].filter(Boolean);

  return (
    <nav
      aria-label="特集・ランキング"
      className="fixed left-3 md:left-5 bottom-4 md:bottom-6 z-[80] flex flex-col gap-2.5"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          prefetch={false}
          onClick={() => track(it.href)}
          className="w-[54px] h-[54px] md:w-[62px] md:h-[62px] rounded-full bg-white flex flex-col items-center justify-center no-underline leading-none"
          style={{ border: `2px solid ${it.border}`, color: it.color, boxShadow: "0 4px 14px rgba(40,28,18,0.18)" }}
        >
          <Icon name={it.icon} size={20} />
          <span className="mt-0.5 text-[9px] md:text-[10px] font-bold whitespace-nowrap">{it.label}</span>
        </Link>
      ))}
    </nav>
  );
}
