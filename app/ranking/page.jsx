"use client";
import { Fragment, useState } from "react";
import Link from "next/link";
import GachaMachine from "../../components/GachaMachine";
import ReceiptPaper from "../../components/ReceiptPaper";
import Footer from "../../components/Footer";
import Breadcrumb from "../../components/Breadcrumb";
import NewArrivalsSection from "../../components/NewArrivalsSection";
import AdUnit, { useInFeedGrid } from "../../components/AdUnit";
import products from "../../data/products.json";
import { getStatus } from "../../lib/product-status";
import { rankByClicks, rankByViews, POPULARITY_UPDATED_AT, POPULARITY_WINDOW_DAYS } from "../../lib/popularity";
import { getPopularBrands } from "../../lib/browse";
import { RANKING_LIMIT, RANKING_MIN_ITEMS } from "./config";

// 指標は通販サイトへのクリック数（affiliate_click）。理由は lib/popularity.js。
const RANKED = rankByClicks(products, { limit: RANKING_LIMIT });
// 発売前の商品はまだクリックが付かないので、閲覧数で別枠に見せる（「来月なにが来る？」需要）
const UPCOMING = rankByViews(
  products.filter((p) => getStatus(p) === "upcoming"),
  { limit: 8 }
);
const READY = RANKED.length >= RANKING_MIN_ITEMS;

function formatUpdated(iso) {
  if (!iso) return null;
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000); // JST
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

function RankBadge({ rank }) {
  const medal = { 1: "#E0A100", 2: "#9AA3AD", 3: "#B87333" }[rank];
  return (
    <span
      className="absolute -top-1.5 -left-1.5 z-[2] min-w-[28px] h-[28px] px-1 flex items-center justify-center rounded-full font-pixel text-[11px] shadow pointer-events-none"
      style={{ background: medal || "#FFFDF8", color: medal ? "#fff" : "#6B5B4E", border: medal ? "none" : "1px solid #E5DCCB" }}
    >
      {rank}
    </span>
  );
}

export default function RankingPage() {
  const [selected, setSelected] = useState(null);
  const { isBandAt, firstBandAt } = useInFeedGrid();
  const updated = formatUpdated(POPULARITY_UPDATED_AT);
  const brands = getPopularBrands(RANKED, { limit: 10 });

  return (
    <>
      <header className="bg-cream border-b-2 border-cream-border px-4 pt-4 pb-3">
        <Link href="/" className="font-pixel text-[10px] text-brand-sub no-underline hover:text-brand-accent transition-colors">
          ← トップにもどる
        </Link>
        <div className="text-center mt-2">
          <h1 className="m-0 font-normal">
            <span className="block font-pixel text-[12px] text-brand-accent animate-float">にんき ランキング</span>
            <span className="block font-pixel text-[10px] text-brand-sub mt-1">ガチャガチャ・カプセルトイ</span>
          </h1>
        </div>
      </header>

      <main className="px-2.5 pt-3 pb-20 relative" style={{ minHeight: "calc(100vh - 120px)" }}>
        <div className="absolute inset-0 pointer-events-none opacity-50"
          style={{ backgroundImage: "radial-gradient(circle, #F0E6D6 1px, transparent 1px)", backgroundSize: "20px 20px" }} />

        <Breadcrumb items={[{ name: "ホーム", href: "/" }, { name: "人気ランキング" }]} />

        {READY ? (
          <>
            {/* 集計の説明は一覧の下へ（上にあると商品が押し下がるだけ。2026-12-17） */}
            <div className="mt-3" />
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 relative z-[1]">
              {RANKED.map((p, i) => (
                <Fragment key={p.id}>
                  {isBandAt(i) && <AdUnit name="inFeed" className="col-span-full my-2" insClass="min-h-[280px] md:min-h-[120px]" />}
                  <div className="relative">
                    <RankBadge rank={i + 1} />
                    <GachaMachine product={p} index={i} onClick={setSelected} />
                  </div>
                </Fragment>
              ))}
            </div>
            {RANKED.length <= firstBandAt && <AdUnit name="inFeed" />}

            {UPCOMING.length >= 4 && (
              <section className="mt-10 px-1 relative z-[1]">
                <h2 className="text-sm font-bold text-brand-text mb-3 border-l-4 border-brand-accent pl-3">
                  👀 発売前から注目されているガチャ
                </h2>
                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
                  {UPCOMING.map((p, i) => (
                    <GachaMachine key={p.id} product={p} index={i} onClick={setSelected} />
                  ))}
                </div>
              </section>
            )}

            {brands.length > 0 && (
              <section className="mt-10 px-1 relative z-[1]">
                <h2 className="text-sm font-bold text-brand-text mb-3">ランキング上位のキャラ・ブランドから探す</h2>
                <div className="flex flex-wrap gap-2">
                  {brands.map((b) => (
                    <Link
                      key={b.slug}
                      href={`/brand/${b.slug}`}
                      className="px-3 py-1.5 bg-white border border-cream-border rounded-full text-xs text-brand-text no-underline hover:border-brand-accent transition-colors"
                    >
                      {b.name}
                    </Link>
                  ))}
                </div>
              </section>
            )}

            <p className="mt-8 text-[11px] text-brand-sub leading-relaxed px-1 relative z-[1]">
              ※直近{POPULARITY_WINDOW_DAYS}日に、ガチャなうから楽天・Amazonでよくチェックされたガチャガチャの上位{RANKED.length}件です。
              {updated && `${updated}更新。`}毎日自動で入れ替わります。
            </p>

            <AdUnit name="multiplex" format="autorelaxed" label="" minHeight={320} />
          </>
        ) : (
          <div className="text-center py-10 text-brand-sub font-pixel text-[11px] leading-[2.2] relative z-[1]">
            📊<br />ランキングは<br />じゅんび中だよ
          </div>
        )}

        <NewArrivalsSection excludeIds={RANKED.map((p) => p.id)} />
      </main>

      <Footer />

      {selected && <ReceiptPaper product={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
