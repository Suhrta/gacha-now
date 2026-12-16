"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Icon from "./Icon";

// TOPの左下に追従する丸ボタン（2026-12-17）。右だと右列カードの価格に重なるので左に置く。
// 以前はヒーローに横長ボタンを3つ並べていたが、スマホで商品一覧が2画面目まで押し下がっていたので、
// ヒーローからは外してここに移した。押された数は hub_click（placement: "fab"）で見る。
// スクロール中はカードに重ならないよう小さく（アイコンだけ・半透明）し、止まって0.25秒で元の大きさに戻す。
function track(href) {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", "hub_click", { category: href.split("/")[1], link_url: href, placement: "fab" });
}

export default function FloatingNav({ nextMonth }) {
  const [scrolling, setScrolling] = useState(false);

  useEffect(() => {
    let timer = null;
    const onScroll = () => {
      setScrolling(true);
      clearTimeout(timer);
      timer = setTimeout(() => setScrolling(false), 250);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
    };
  }, []);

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
      aria-label="ランキング・新作・シリーズ"
      className="fixed left-3 md:left-5 bottom-4 md:bottom-6 z-[80] flex flex-col"
      style={{
        paddingBottom: "env(safe-area-inset-bottom)",
        gap: scrolling ? 6 : 10,
        opacity: scrolling ? 0.75 : 1,
        transition: "gap 200ms ease, opacity 200ms ease",
      }}
    >
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          prefetch={false}
          onClick={() => track(it.href)}
          className={`rounded-full bg-white flex flex-col items-center justify-center no-underline leading-none ${
            scrolling ? "w-[34px] h-[34px]" : "w-[54px] h-[54px] md:w-[62px] md:h-[62px]"
          }`}
          style={{
            border: `2px solid ${it.border}`,
            color: it.color,
            boxShadow: "0 4px 14px rgba(40,28,18,0.18)",
            transition: "width 200ms ease, height 200ms ease",
          }}
        >
          <Icon name={it.icon} size={scrolling ? 16 : 20} />
          {!scrolling && <span className="mt-0.5 text-[9px] md:text-[10px] font-bold whitespace-nowrap">{it.label}</span>}
        </Link>
      ))}
    </nav>
  );
}
