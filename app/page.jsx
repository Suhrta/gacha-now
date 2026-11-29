"use client";
import { Fragment, useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import Header from "../components/Header";
import GachaMachine from "../components/GachaMachine";
import ReceiptPaper from "../components/ReceiptPaper";
import Footer from "../components/Footer";
import FilterTabs from "../components/FilterTabs";
import InstaCapsule from "../components/InstaCapsule";
import AdUnit, { useInFeedGrid } from "../components/AdUnit";
import products from "../data/products.json";
import { CHARACTERS } from "../data/characters";
import { SERIES } from "../data/series";
import { getAllReleaseMonths, formatYearMonth, getReleaseYearMonth } from "../lib/release";
import { comparePopularity } from "../lib/popularity";

// 1ページの表示件数。グリッドは 2/3/4/6 列に変化するので、
// どの段でも行が埋まるよう 12 の倍数に揃えている（5列のときだけ端数が出る）。
// スマホは2列なので24件だと12行=約4.4画面ぶんになり、下の導線が遠すぎる。
// 12件（6行=約2.2画面）に落とす。
const ITEMS_PER_PAGE = 24;
const ITEMS_PER_PAGE_MOBILE = 12;
// グリッドが2列から3列に変わる境界（Tailwind の md）
const DESKTOP_QUERY = "(min-width: 768px)";
// トップに出す導線チップの件数。残りは各一覧ページ側が持つ
const DISCOVERY_PREVIEW = 12;
const RELEASE_MONTHS = getAllReleaseMonths(products);

// 翌月の発売月ページ（存在する場合のみ）。「来月何が出る？」需要への上部導線 + 内部リンク強化
const NEXT_MONTH = (() => {
  const now = new Date();
  const m = now.getMonth() + 2;
  const ym = `${m > 12 ? now.getFullYear() + 1 : now.getFullYear()}-${String(m > 12 ? m - 12 : m).padStart(2, "0")}`;
  return RELEASE_MONTHS.includes(ym) ? ym : null;
})();

const PRIORITY_BRANDS = ["サンリオ", "たまごっち", "ちいかわ", "ポケモン"];
const FIXED_OTHER = "その他";

function getSortedBrands() {
  const brandCounts = {};
  products.forEach((p) => {
    brandCounts[p.brand] = (brandCounts[p.brand] || 0) + 1;
  });
  const allBrands = Array.from(new Set(products.map((p) => p.brand)));
  const priority = PRIORITY_BRANDS.filter((b) => allBrands.includes(b));
  const hasOther = allBrands.includes(FIXED_OTHER);
  const rest = allBrands
    .filter((b) => !PRIORITY_BRANDS.includes(b) && b !== FIXED_OTHER)
    .sort((a, b) => (brandCounts[b] || 0) - (brandCounts[a] || 0));
  return ["すべて", ...priority, ...(hasOther ? [FIXED_OTHER] : []), ...rest];
}

const BRANDS = getSortedBrands();

// ブランド別ページ（/brand/[slug]）への導線。2件以上あるブランドを商品数順に
const BRAND_LINKS = Object.values(
  products.reduce((acc, p) => {
    if (!p.brandSlug || p.brand === "その他") return acc;
    if (!acc[p.brandSlug]) acc[p.brandSlug] = { slug: p.brandSlug, name: p.brand, count: 0 };
    acc[p.brandSlug].count += 1;
    return acc;
  }, {})
)
  .filter((b) => b.count >= 2)
  .sort((a, b) => b.count - a.count);

// トップ下部の探索導線。各カテゴリは上位 DISCOVERY_PREVIEW 件だけ出し、
// 全件は一覧ページ（/character・/release・/brand・/series）へ送る。
// 全件並べるとブランドだけで79件になり、スマホで2〜3画面分がチップで埋まる。
const DISCOVERY = [
  {
    icon: "\ud83d\udd0e",
    title: "キャラ・テーマから探す",
    href: "/character",
    items: CHARACTERS.map((c) => ({ href: `/character/${c.slug}`, label: `#${c.name}` })),
  },
  {
    icon: "\ud83d\udcc5",
    title: "発売月から探す",
    href: "/release",
    items: RELEASE_MONTHS.map((m) => ({ href: `/release/${m}`, label: `${formatYearMonth(m)}発売` })),
  },
  {
    icon: "\ud83c\udfed",
    title: "メーカー・ブランドから探す",
    href: "/brand",
    items: BRAND_LINKS.map((b) => ({ href: `/brand/${b.slug}`, label: b.name })),
  },
  {
    icon: "\ud83c\udf81",
    title: "シリーズから探す",
    href: "/series",
    items: SERIES.map((sr) => ({ href: `/series/${sr.slug}`, label: sr.name })),
  },
];

// ハブ導線が実際に押されているかの計測。一覧の下に置く価値があるのか、
// ページ送りを「もっと見る」に変えてよいのかを推測でなく実測で決めるため。
function trackHubClick(sectionHref, href, placement) {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", "hub_click", {
    category: sectionHref.replace("/", ""),
    link_url: href,
    placement,
  });
}

function getLiveCounts() {
  let available = 0;
  let newCount = 0;
  products.forEach((p) => {
    const status = getStatus(p);
    if (status === "available") available += 1;
    if (status === "new") newCount += 1;
  });
  return { available, newCount, total: products.length };
}

function getStatus(product) {
  const rw = product.releaseWeek || "未定";
  if (rw === "発売中") return "available";
  if (rw === "未定") return "upcoming";
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const monthMatch = rw.match(/(\d+)月/);
  if (!monthMatch) return "new";
  const releaseMonth = parseInt(monthMatch[1]);
  if (releaseMonth < currentMonth) return "available";
  if (releaseMonth === currentMonth) return "new";
  return "upcoming";
}

function releaseWeekToNum(str) {
  if (!str || str === "未定") return 8888;
  const m = str.match(/(\d+)月/);
  const w = str.match(/第(\d+)週/);
  const d = str.match(/(\d+)日/);
  const month = m ? parseInt(m[1]) : 99;
  if (w) return month * 100 + parseInt(w[1]);
  if (d) return month * 100 + Math.ceil(parseInt(d[1]) / 7);
  return month * 100 + 9;
}

function sortProducts(list, tab) {
  if (tab === "available") {
    return [...list].sort((a, b) => releaseWeekToNum(b.releaseWeek) - releaseWeekToNum(a.releaseWeek));
  }
  if (tab === "new" || tab === "upcoming") {
    return [...list].sort((a, b) => {
      const pop = comparePopularity(a, b);
      if (pop !== 0) return pop;
      return releaseWeekToNum(a.releaseWeek) - releaseWeekToNum(b.releaseWeek);
    });
  }
  // すべて: 新しさ最優先（当月新作 → 発売予定 → 未定 → 先月=1か月以内 → それ以前）。
  // 人気は同じ鮮度グループ内でのみ効かせる。以前はHOTが最優先だったため、
  // 人気ブランドの数か月前の商品が他ブランドの新作を押し下げていた。
  // 人気の中身は GA4 実測のクリック率（lib/popularity.js）。データが無い間は従来の hot 判定。
  return [...list].sort((a, b) => {
    const aT = freshnessTier(a);
    const bT = freshnessTier(b);
    if (aT !== bT) return aT - bT;
    const pop = comparePopularity(a, b);
    if (pop !== 0) return pop;
    // 発売予定は発売が近い順、発売済みは新しい順
    const aK = releaseSortKey(a);
    const bK = releaseSortKey(b);
    return aT === 1 ? aK - bK : bK - aK;
  });
}

// 年をまたいでも比較できる発売月インデックス（年*12+月）
function releaseMonthIndex(product) {
  const ym = getReleaseYearMonth(product);
  if (!ym) return null;
  const [y, m] = ym.split("-").map(Number);
  return y * 12 + m;
}

// 鮮度グループ: 0=当月新作 / 1=発売予定 / 2=発売日未定 / 3=先月(1か月以内) / 4=それ以前
function freshnessTier(product) {
  const rw = product.releaseWeek || "未定";
  const idx = releaseMonthIndex(product);
  if (idx === null) return rw === "発売中" ? 4 : 2;
  const now = new Date();
  const monthsAgo = now.getFullYear() * 12 + (now.getMonth() + 1) - idx;
  if (monthsAgo < 0) return 1;
  if (monthsAgo === 0) return 0;
  if (monthsAgo === 1) return 3;
  return 4;
}

// 鮮度グループ内の並び替えキー（発売月インデックス + 週）
function releaseSortKey(product) {
  const idx = releaseMonthIndex(product);
  if (idx === null) return 0;
  return idx * 100 + (releaseWeekToNum(product.releaseWeek) % 100);
}

const STATUS_TABS = [
  { key: "all", label: "すべて" },
  { key: "available", label: "発売中" },
  { key: "new", label: "新作" },
  { key: "upcoming", label: "発売予定 ⭐" },
  { key: "favorites", label: "お気に入り" },
];

// 最終更新日はメタデータ（title・description）と同じ算出元を使い、表示と食い違わないようにする

export default function HomePage() {
  const [brand, setBrand] = useState("すべて");
  const [selected, setSelected] = useState(null);
  const [statusTab, setStatusTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  // SSGのHTMLはデスクトップ件数で生成されるため、初期値を合わせてハイドレーション
  // 不一致を避ける。スマホでは描画後に12件へ絞る（13件目以降は画面外なので目立たない）
  const [perPage, setPerPage] = useState(ITEMS_PER_PAGE);
  const [favorites, setFavorites] = useState(new Set());
  const { isBandAt, firstBandAt } = useInFeedGrid();
  const heroSearchRef = useRef(null);
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const touchEndX = useRef(0);
  // 横スクロールできる要素の上で始まった指の動きは、ブランド切替に横取りしない
  const swipeIgnored = useRef(false);

  const { available, newCount, total } = getLiveCounts();

  // localStorage からお気に入り読み込み
  useEffect(() => {
    try {
      const saved = localStorage.getItem("gacha-favorites");
      if (saved) setFavorites(new Set(JSON.parse(saved)));
    } catch {}
  }, []);

  // お気に入り登録/解除
  const toggleFavorite = useCallback((productId) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      const adding = !next.has(productId);
      if (adding) {
        next.add(productId);
      } else {
        next.delete(productId);
      }
      // 利用実態の計測（localStorageのみだと集計不能なため）
      if (typeof window !== "undefined" && typeof window.gtag === "function") {
        window.gtag("event", "favorite_toggle", { action: adding ? "add" : "remove", item_id: productId });
      }
      try { localStorage.setItem("gacha-favorites", JSON.stringify([...next])); } catch {}
      return next;
    });
  }, []);

  const handleHeaderSearchClick = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => heroSearchRef.current?.focus(), 300);
  }, []);

  const handleHeaderFavoritesClick = useCallback(() => {
    setStatusTab("favorites");
  }, []);

  const handleHeaderNewClick = useCallback(() => {
    setStatusTab("new");
  }, []);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const apply = () => setPerPage(mq.matches ? ITEMS_PER_PAGE : ITEMS_PER_PAGE_MOBILE);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // タブを切り替えたら1ページ目に戻すが、スクロール位置はそのままにする。
  // 一覧を見ている途中でタブを押すと先頭へ飛ばされ、押したタブ自体が画面外へ
  // 出てしまうため、ページが再読み込みされたように感じられていた（2026-08-18）。
  useEffect(() => {
    setPage(1);
  }, [brand, statusTab]);

  // 検索だけは先頭へ戻す。ヘッダーは sticky でどこからでも検索できるので、
  // 結果が出たときに一覧のどこにいるか分からなくなるのを避ける。
  useEffect(() => {
    setPage(1);
    window.scrollTo(0, 0);
  }, [searchQuery]);

  // 指を置いた位置から <main> までの間に、横スクロールできる要素があるか。
  //
  // ブランドタブやステータスタブは横スクロールする帯なので、そこを送る指の動きは
  // 「タブを見せて」であって「隣のブランドに切り替えて」ではない。両方が反応すると、
  // タブを1つ横へ送るたびにブランドが変わり、先頭スクロール＋一覧の再描画が走って
  // ページが再読み込みされたように見えていた（2026-08-17 に報告）。
  //
  // 個々の要素に印を付ける代わりにCSSの overflow-x で判定する。後から横スクロール
  // する帯を足したときに、ここへの追記を忘れて同じ不具合が再発しないようにするため。
  //
  // 「今この幅で実際に溢れているか」は見ない。ステータスタブのように画面幅次第で
  // 溢れたり溢れなかったりする帯があり、幅で判定すると端末によって挙動が変わるため。
  const startedInHorizontalScroller = (target, root) => {
    for (let el = target; el && el !== root; el = el.parentElement) {
      const overflowX = window.getComputedStyle(el).overflowX;
      if (overflowX === "auto" || overflowX === "scroll") return true;
    }
    return false;
  };

  const handleTouchStart = (e) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    swipeIgnored.current = startedInHorizontalScroller(e.target, e.currentTarget);
  };
  const handleTouchEnd = (e) => {
    if (swipeIgnored.current) return;
    touchEndX.current = e.changedTouches[0].clientX;
    const diff = touchStartX.current - touchEndX.current;
    const vertical = Math.abs(touchStartY.current - e.changedTouches[0].clientY);
    // 縦スクロールのついでの横ブレで切り替わらないよう、明確に横向きのときだけ効かせる
    if (Math.abs(diff) <= 80 || Math.abs(diff) < vertical * 1.5) return;
    const currentIdx = BRANDS.findIndex((b) => b === brand);
    if (diff > 0 && currentIdx < BRANDS.length - 1) {
      setBrand(BRANDS[currentIdx + 1]);
    } else if (diff < 0 && currentIdx > 0) {
      setBrand(BRANDS[currentIdx - 1]);
    }
  };

  let filtered = brand === "すべて" ? [...products] : products.filter((p) => p.brand === brand);

  // お気に入りタブ
  if (statusTab === "favorites") {
    filtered = filtered.filter((p) => favorites.has(p.id));
  } else if (statusTab !== "all") {
    filtered = filtered.filter((p) => getStatus(p) === statusTab);
  }
  if (searchQuery.trim()) {
    const q = searchQuery.trim().toLowerCase();
    filtered = filtered.filter((p) =>
      p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q)
    );
  }
  filtered = sortProducts(filtered, statusTab);

  const hasUpcoming = products.some((p) => getStatus(p) === "upcoming");
  const visibleTabs = hasUpcoming ? STATUS_TABS : STATUS_TABS.filter((t) => t.key !== "upcoming");

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  // フィルタで件数が減ったとき、現在ページが範囲外にならないようにする
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * perPage;
  const visible = filtered.slice(startIndex, startIndex + perPage);

  const goToPage = (next) => {
    setPage(Math.min(Math.max(next, 1), totalPages));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      <Header onSearchClick={handleHeaderSearchClick} onFavoritesClick={handleHeaderFavoritesClick} onNewClick={handleHeaderNewClick} />

      <main
        className="pt-6 pb-12 relative flex-1"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* ヒーローセクション */}
        <section
          className="rounded-3xl p-5 md:px-10 md:pt-8 md:pb-6 relative overflow-hidden"
          style={{ background: "linear-gradient(135deg, #FFF9F5 0%, #FFFFFF 40%, #F8FAFE 100%)" }}
        >
          {/* 装飾スパークル */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            <span style={{ position: 'absolute', top: '8%',  left: '6%',  fontSize: 18, color: '#FBCFE8' }}>✦</span>
            <span style={{ position: 'absolute', top: '18%', left: '52%', fontSize: 14, color: '#FDE68A' }}>✦</span>
            <span style={{ position: 'absolute', top: '12%', right: '4%', fontSize: 22, color: '#FCD34D' }}>✨</span>
            <span style={{ position: 'absolute', bottom: '20%', left: '8%', fontSize: 16, color: '#A7F3D0' }}>✦</span>
            <span style={{ position: 'absolute', bottom: '12%', left: '40%', fontSize: 14, color: '#BFDBFE' }}>✦</span>
            <span style={{ position: 'absolute', bottom: '30%', right: '10%', fontSize: 18, color: '#FBCFE8' }}>✨</span>
            <span style={{ position: 'absolute', top: '30%', left: '15%', width: 6, height: 6, borderRadius: '50%', background: '#FECACA', display: 'inline-block' }} />
            <span style={{ position: 'absolute', top: '40%', right: '20%', width: 5, height: 5, borderRadius: '50%', background: '#BFDBFE', display: 'inline-block' }} />
            <span style={{ position: 'absolute', bottom: '15%', left: '60%', width: 7, height: 7, borderRadius: '50%', background: '#FDE68A', display: 'inline-block' }} />
            <span style={{ position: 'absolute', bottom: '40%', right: '5%', width: 5, height: 5, borderRadius: '50%', background: '#C7D2FE', display: 'inline-block' }} />
          </div>
          <div className="relative z-10 grid grid-cols-1 md:grid-cols-[1.4fr_1fr] gap-6 md:gap-8 items-center">
            {/* 左: コピー + 統計 + 検索 */}
            <div>
              {/* コピー（モバイルは小さい画像と横並び） */}
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <h1 className="text-3xl md:text-4xl lg:text-5xl font-black text-brand-text leading-tight break-keep">
                    ガチャガチャ<br />
                    新作・最新情報<br />
                    ぜんぶ<span className="text-brand-accent">チェック</span>
                  </h1>
                  <p className="mt-3 text-sm md:text-base text-brand-sub leading-relaxed">
                    <span className="md:hidden">新作・発売中・発売予定の<br />ガチャガチャ最新情報を毎日更新！</span>
                    <span className="hidden md:inline">
                      新作・発売中・発売予定のガチャガチャ最新情報を毎日更新でまとめてチェック。<br />
                      お気に入りを見つけて、ガチャライフをもっと楽しく！
                    </span>
                  </p>
                </div>
                {/* モバイル専用: タイトル横の小さい画像 */}
                <img
                  src="/icons/hero-gacha-machine.png"
                  alt="ガチャマシン"
                  className="block md:hidden max-w-[100px] w-full animate-float shrink-0 pointer-events-none"
                />
              </div>

              {/* 統計（モバイルはファーストビュー整理のため非表示） */}
              <div className="hidden md:flex md:flex-wrap md:items-center gap-2 mt-5">
                <button
                  onClick={() => setStatusTab("new")}
                  className="flex items-center justify-center gap-1 sm:gap-1.5 bg-white rounded-full shadow-sm border border-cream-border px-2 sm:pl-2 sm:pr-3 py-1.5 cursor-pointer hover:border-brand-accent transition-colors"
                >
                  <img src="/icons/icon-stat-new.png" alt="" className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7" />
                  <span className="text-[10px] sm:text-xs text-brand-sub">新作</span>
                  <span className="text-sm sm:text-base lg:text-lg font-bold text-brand-accent">{newCount}</span>
                  <span className="hidden sm:inline text-xs text-brand-sub">件</span>
                </button>
                <button
                  onClick={() => setStatusTab("available")}
                  className="flex items-center justify-center gap-1 sm:gap-1.5 bg-white rounded-full shadow-sm border border-cream-border px-2 sm:pl-2 sm:pr-3 py-1.5 cursor-pointer hover:border-brand-accent transition-colors"
                >
                  <img src="/icons/icon-stat-available.png" alt="" className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7" />
                  <span className="text-[10px] sm:text-xs text-brand-sub">発売中</span>
                  <span className="text-sm sm:text-base lg:text-lg font-bold text-brand-purple">{available}</span>
                  <span className="hidden sm:inline text-xs text-brand-sub">件</span>
                </button>
                <div className="flex items-center justify-center gap-1 sm:gap-1.5 bg-white rounded-full shadow-sm border border-cream-border px-2 sm:pl-2 sm:pr-3 py-1.5">
                  <img src="/icons/icon-stat-total.png" alt="" className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7" />
                  <span className="text-[10px] sm:text-xs text-brand-sub">全件数</span>
                  <span className="text-sm sm:text-base lg:text-lg font-bold text-brand-pink">{total}</span>
                  <span className="hidden sm:inline text-xs text-brand-sub">件</span>
                </div>
              </div>

              {/* 検索バー */}
              <div className="mt-4">
                <div className="bg-white rounded-full border border-cream-border pl-3 pr-1 py-1 flex items-center gap-1.5 min-w-0">
                  <span className="text-brand-sub shrink-0">🔍</span>
                  <input
                    ref={heroSearchRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="商品・キャラ名で検索"
                    className="flex-1 min-w-0 bg-transparent outline-none text-sm text-brand-text py-1.5"
                    style={{ border: "none" }}
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      className="text-brand-sub cursor-pointer bg-transparent border-none px-1 shrink-0"
                      aria-label="検索クリア"
                    >
                      ✕
                    </button>
                  )}
                  <button
                    onClick={() => heroSearchRef.current?.blur()}
                    className="bg-brand-accent text-white rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer border-none hover:opacity-90 transition-opacity shrink-0"
                  >
                    検索
                  </button>
                </div>
                <div className="flex gap-2 mt-4">
                  <Link
                    href="/series"
                    className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 md:gap-2 px-3 md:px-5 py-2.5 bg-white border-2 border-brand-accent rounded-full text-sm md:text-base font-bold text-brand-accent no-underline hover:bg-brand-accent hover:text-white transition-colors"
                    style={{ boxShadow: "0 3px 0 #E8756D33, 0 4px 12px rgba(232,117,109,0.15)" }}
                  >
                    🎁 シリーズ特集<span className="hidden md:inline">をみる</span>
                    <span>→</span>
                  </Link>
                  {/* 翌月新作への導線（シリーズ特集と同列） */}
                  {NEXT_MONTH && (
                    <Link
                      href={`/release/${NEXT_MONTH}`}
                      className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 md:gap-2 px-3 md:px-5 py-2.5 bg-white border-2 border-brand-purple rounded-full text-sm md:text-base font-bold text-brand-purple no-underline transition-colors"
                      style={{ boxShadow: "0 3px 0 #8B7EC833, 0 4px 12px rgba(139,126,200,0.15)" }}
                    >
                      {Number(NEXT_MONTH.split("-")[1])}月<span className="hidden md:inline">発売</span>の新作
                      <span>→</span>
                    </Link>
                  )}
                </div>

                {/* モバイル: インスタ紹介カプセル */}
                <InstaCapsule variant="mobile" />
              </div>
            </div>

            {/* 右: ガチャマシン画像（PCのみ・やや中央寄り）+ インスタ紹介カプセル */}
            <div className="hidden md:flex justify-center items-center">
              {/* カプセルは筐体画像基準(%)で配置するため、画像サイズのラッパーに relative を張る */}
              <div className="relative">
                <img
                  src="/icons/hero-gacha-machine.png"
                  alt="ガチャマシン"
                  className="w-[150px] lg:w-[190px] xl:w-[210px] animate-float pointer-events-none"
                />
                <InstaCapsule variant="desktop" />
              </div>
            </div>
          </div>
        </section>

        {/* ブランドフィルター */}
        <div className="mt-3 px-1">
          <FilterTabs brands={BRANDS} selected={brand} onSelect={setBrand} />
        </div>

        {/* ステータスタブ */}
        <div className="flex flex-nowrap gap-1 overflow-x-auto overflow-y-hidden touch-pan-x mt-6 mb-2 px-1 relative z-10 border-b border-cream-border">
          {visibleTabs.map((tab) => {
            const active = statusTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setStatusTab(tab.key)}
                className={`shrink-0 px-4 py-3 text-sm whitespace-nowrap transition-colors cursor-pointer bg-transparent border-b-2 -mb-px ${
                  active
                    ? "text-brand-text font-bold border-brand-accent"
                    : "text-brand-sub hover:text-brand-text border-transparent"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="font-sans text-xs text-brand-sub mb-2.5 px-1 relative">
          {statusTab === "favorites"
            ? `⭐ ${filtered.length}件のお気に入り`
            : `${filtered.length}件 ── タップで詳しく！`
          }
        </div>
        {/* ここに key を付けて作り直すと、タブを押すたびに入場アニメーションが
            最初から流れる。先頭へ戻していた頃は演出として成立していたが、
            その場で切り替えるようにした今は、見ている範囲が一度空になって
            1個ずつ現れるだけで落ち着かない。ページ送りと同じく差し替えで扱う。 */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 relative z-[1]">
          {visible.map((p, i) => (
            // 商品IDで持つと、タブを変えたとき全部が別物になって作り直され、
            // 結局その場で1個ずつ現れる動きになる。枠を使い回して中身だけ
            // 差し替えたいので位置で持つ。壊れ画像の判定は GachaMachine 側が
            // product.img の変化で作り直しているため持ち越さない。
            <Fragment key={i}>
              {isBandAt(i) && <AdUnit name="inFeed" className="col-span-full my-2" insClass="min-h-[280px] md:min-h-[120px]" />}
              <GachaMachine
                product={p}
                index={i}
                onClick={setSelected}
                isFavorite={favorites.has(p.id)}
              />
            </Fragment>
          ))}
        </div>

        {/* ページ送り。件数を足していく方式だと一覧が下へ伸び続け、
            この下のキャラ・メーカー・シリーズ導線が遠ざかっていくため、
            1ページの高さを一定に保つ */}
        {totalPages > 1 && (
          <nav className="flex flex-col items-center gap-2 py-6" aria-label="ページ送り">
            <div className="flex items-center gap-2">
              <button
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage === 1}
                className="px-4 py-2.5 bg-white border-2 border-cream-border rounded-full text-sm font-bold text-brand-text disabled:opacity-40 disabled:cursor-default enabled:hover:border-brand-accent enabled:cursor-pointer transition-colors"
              >
                ← 前
              </button>
              <span className="font-sans text-sm font-bold text-brand-text tabular-nums px-2">
                {currentPage} / {totalPages}
              </span>
              <button
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage === totalPages}
                className="px-4 py-2.5 bg-white border-2 border-cream-border rounded-full text-sm font-bold text-brand-text disabled:opacity-40 disabled:cursor-default enabled:hover:border-brand-accent enabled:cursor-pointer transition-colors"
              >
                次 →
              </button>
            </div>
            <div className="font-sans text-[11px] text-brand-sub tabular-nums">
              {startIndex + 1}〜{startIndex + visible.length}件目 / 全{filtered.length}件
            </div>
          </nav>
        )}

        {filtered.length === 0 && (
          <div className="text-center py-10 text-brand-sub font-sans text-sm leading-[2.2]">
            {statusTab === "favorites" ? (
              <>⭐<br />お気に入りはまだないよ<br />商品をタップして⭐で登録しよう！</>
            ) : searchQuery ? (
              <>🔍<br />「{searchQuery}」の<br />商品は見つからなかったよ</>
            ) : (
              <>🎪<br />このカテゴリの<br />商品はまだないよ</>
            )}
          </div>
        )}

        {/* 表示件数が少なくて帯を挟む行が無いときだけ、グリッドの直下に落とす */}
        {visible.length > 0 && visible.length <= firstBandAt && <AdUnit name="inFeed" />}

        {/* 一覧を見終わって「次を探す」文脈。カードのグリッドが続くページなので
            グリッド型のネイティブ広告が馴染む。ラベルはGoogleが枠内に描く */}
        <AdUnit name="multiplex" format="autorelaxed" label="" minHeight={320} />

        {/* 食玩カテゴリへの導線。
            DISCOVERY に混ぜず単独のカードにしているのは、このページが "use client" で
            既に products.json をクライアントに積んでおり、月別チップを出すために
            shokugan.json まで積むとバンドルがさらに膨らむため。
            リンク1本ならデータ参照が要らない。 */}
        <Link
          href="/shokugan"
          onClick={() => trackHubClick("/shokugan", "/shokugan", "all")}
          className="mt-12 flex items-center gap-2 px-4 py-3 bg-white border-2 border-brand-accent rounded-xl no-underline hover:bg-cream-dark transition-colors"
        >
          <span className="text-lg shrink-0">🍬</span>
          <span className="text-xs font-bold text-brand-text leading-snug">
            食玩（ウエハース・シール付きなど）の新作もチェックする
          </span>
          <span className="text-brand-accent text-sm shrink-0 ml-auto">→</span>
        </Link>

        {/* キャラ・発売月・ブランド・シリーズへの導線。
            各カテゴリは先頭 DISCOVERY_PREVIEW 件だけ出し、残りは一覧ページへ送る */}
        <section className="mt-12 px-1">
          {DISCOVERY.map((d) => (
            <div key={d.href} className="mt-6 first:mt-0">
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h2 className="text-lg md:text-xl font-bold text-brand-text flex items-center gap-2">
                  <span>{d.icon}</span> {d.title}
                </h2>
                <Link
                  href={d.href}
                  onClick={() => trackHubClick(d.href, d.href, "all")}
                  className="text-xs text-brand-accent font-bold no-underline shrink-0 hover:underline"
                >
                  すべて見る（{d.items.length}）→
                </Link>
              </div>
              <div className="flex flex-wrap gap-2">
                {d.items.slice(0, DISCOVERY_PREVIEW).map((it) => (
                  <Link
                    key={it.href}
                    href={it.href}
                    onClick={() => trackHubClick(d.href, it.href, "chip")}
                    className="px-3 py-1.5 bg-white border border-cream-border rounded-full text-xs text-brand-text no-underline hover:border-brand-accent transition-colors"
                  >
                    {it.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </section>
      </main>
      <Footer />
      {selected && (
        <ReceiptPaper
          product={selected}
          onClose={() => setSelected(null)}
          isFavorite={favorites.has(selected.id)}
          onToggleFavorite={toggleFavorite}
        />
      )}
    </>
  );
}
