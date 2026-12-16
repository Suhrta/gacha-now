"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Icon from "./Icon";

// 全ページ共通の上部バー（2026-12-17 までは TOP にしか無かった）。RootLayout で出す。
// 検索・お気に入り・新作は TOP の一覧を操作するボタンなので、
//   TOP にいるとき: "gn-header" イベントを投げて TOP（app/page.jsx）に処理させる
//   ほかのページ:   /?open=search|favorites|new へ移動し、TOP が読み込み時に開く
export const HEADER_EVENT = "gn-header";

export default function Header() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  const act = (action) => {
    setDrawerOpen(false);
    if (pathname === "/") window.dispatchEvent(new CustomEvent(HEADER_EVENT, { detail: action }));
    else router.push(`/?open=${action}`);
  };
  const handleSearch = () => act("search");
  const handleFavorites = () => act("favorites");
  const handleNew = () => act("new");

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-cream-border">
      <div className="max-w-site mx-auto px-4 py-3 flex items-center justify-between gap-4">
        {/* 左: ロゴ */}
        <Link href="/" className="flex items-center no-underline shrink-0" aria-label="ガチャなう">
          <img src="/icons/logo-full.png" alt="ガチャなう" className="h-11 md:h-12 w-auto" />
        </Link>

        {/* 中央: PCナビ */}
        <nav className="hidden md:flex items-center gap-6">
          <button
            onClick={handleNew}
            className="text-sm text-brand-sub hover:text-brand-text transition-colors bg-transparent border-none cursor-pointer p-0"
          >
            新作
          </button>
          {/* /ranking は11/29に作ったがどこからもリンクが無かった（2026-12-17 追加）。新作の次に置く */}
          <Link
            href="/ranking"
            className="text-sm text-brand-sub hover:text-brand-text transition-colors no-underline"
          >
            人気ランキング
          </Link>
          <Link
            href="/blog"
            className="text-sm text-brand-sub hover:text-brand-text transition-colors no-underline"
          >
            ブログ
          </Link>
          {/* 食玩はサブカテゴリ。主役はガチャガチャなので、他と同じ見た目にして
              バッジや色は付けず、新作・ブログより後ろに置く。 */}
          <Link
            href="/shokugan"
            className="text-sm text-brand-sub hover:text-brand-text transition-colors no-underline"
          >
            食玩
          </Link>
          <Link
            href="/about"
            className="text-sm text-brand-sub hover:text-brand-text transition-colors no-underline"
          >
            About
          </Link>
        </nav>

        {/* 右: アクション */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleSearch}
            aria-label="検索"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-cream-dark transition-colors cursor-pointer bg-transparent border-none"
          >
            <Icon name="search" size={18} className="text-brand-text" />
          </button>
          <button
            onClick={handleFavorites}
            className="hidden md:inline-flex items-center gap-1 text-sm text-brand-sub hover:text-brand-text transition-colors cursor-pointer bg-transparent border-none px-1"
          >
            <Icon name="heart" />
            <span>お気に入り</span>
          </button>
          <button
            onClick={() => setDrawerOpen((v) => !v)}
            aria-label="メニュー"
            className="md:hidden w-9 h-9 rounded-full flex items-center justify-center hover:bg-cream-dark transition-colors cursor-pointer bg-transparent border-none"
          >
            <span className="text-lg">{drawerOpen ? "✕" : "☰"}</span>
          </button>
        </div>
      </div>

      {/* モバイルドロワー */}
      {drawerOpen && (
        <div className="md:hidden border-t border-cream-border bg-white">
          <div className="px-4 py-3 flex flex-col gap-3">
            <button
              onClick={handleNew}
              className="text-left text-sm text-brand-text bg-transparent border-none p-0 py-1 cursor-pointer"
            >
              新作
            </button>
            <Link
              href="/ranking"
              className="text-sm text-brand-text no-underline py-1"
              onClick={() => setDrawerOpen(false)}
            >
              人気ランキング
            </Link>
            <Link
              href="/blog"
              className="text-sm text-brand-text no-underline py-1"
              onClick={() => setDrawerOpen(false)}
            >
              ブログ
            </Link>
            <Link
              href="/shokugan"
              className="text-sm text-brand-text no-underline py-1"
              onClick={() => setDrawerOpen(false)}
            >
              食玩
            </Link>
            <Link
              href="/about"
              className="text-sm text-brand-text no-underline py-1"
              onClick={() => setDrawerOpen(false)}
            >
              About
            </Link>
            <button
              onClick={handleFavorites}
              className="text-left text-sm text-brand-text bg-transparent border-none p-0 py-1 cursor-pointer"
            >
              お気に入り
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
