import Link from "next/link";
import products from "../../data/products.json";
import { browsableSeries, filterProductsBySeries } from "../../data/series";
import { sortByNewest } from "../../lib/product-status";
import ProductThumb from "../../components/ProductThumb";

// 1シリーズあたり横スクロールで見せる商品数
const PREVIEW = 10;

export const metadata = {
  title: "ガチャガチャ シリーズ特集一覧｜めじるしアクセサリー・肩ズン ほか | ガチャなう",
  description:
    "めじるしアクセサリー・肩ズンFig.・フラットガシャポン・つまんでつなげてマスコットなど、作品をまたいで展開されるガチャガチャ（カプセルトイ）の人気シリーズを特集。シリーズごとに新作・全種を一覧でチェックできます。",
  alternates: { canonical: "https://gacha-now.net/series" },
};

export default function SeriesIndexPage() {
  const list = browsableSeries().map((s) => ({
    ...s,
    items: sortByNewest(filterProductsBySeries(products, s)),
  }));

  return (
    <div className="px-4 py-6 w-full max-w-4xl mx-auto min-w-0">
      <Link href="/" className="font-pixel text-[10px] text-brand-sub no-underline hover:text-brand-accent transition-colors">
        ← トップにもどる
      </Link>

      <div className="mt-6 text-center">
        <h1 className="font-pixel text-[14px] text-brand-accent">シリーズ特集</h1>
        <p className="font-pixel text-[10px] text-brand-sub mt-2 tracking-[1px]">
          さくひんを またぐ にんき シリーズ
        </p>
      </div>

      {/* シリーズごとに新しい順の商品を横スクロールで見せる。どこを押してもシリーズページへ（2026-12-17）。
          以前はシリーズの説明文を並べていたが、読まれないので商品画像に置き換えた */}
      <div className="mt-6 flex flex-col gap-4 min-w-0">
        {list.filter((s) => s.items.length > 0).map((s) => (
          <section key={s.slug} className="min-w-0 bg-white rounded-xl border-2 border-cream-border px-3 pt-3 pb-2" style={{ boxShadow: "0 4px 16px rgba(74,55,40,0.06)" }}>
            <Link href={`/series/${s.slug}`} className="flex items-baseline justify-between gap-2 mb-2 no-underline">
              <h2 className="m-0 text-sm font-bold text-brand-text">
                {s.name}
                <span className="ml-2 text-[11px] font-normal text-brand-sub">{s.items.length}件</span>
              </h2>
              <span className="text-xs text-brand-accent font-bold whitespace-nowrap">一覧を見る →</span>
            </Link>
            <div className="flex gap-2.5 overflow-x-auto pb-2" style={{ scrollbarWidth: "thin" }}>
              {s.items.slice(0, PREVIEW).map((p) => (
                <Link key={p.id} href={`/series/${s.slug}`} prefetch={false} className="shrink-0 w-[104px] md:w-[120px] no-underline">
                  <ProductThumb product={p} alt={p.name} className="w-full aspect-square object-cover rounded-lg bg-cream-dark" />
                  <div className="mt-1 text-[11px] font-bold text-brand-text leading-snug line-clamp-2">{p.name}</div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-8 text-center">
        <Link
          href="/"
          className="inline-block px-6 py-3 bg-brand-accent text-white font-pixel text-[11px] rounded-lg no-underline"
          style={{ boxShadow: "0 3px 0 #C5534D, 0 4px 12px #E8756D33" }}
        >
          ← トップにもどる
        </Link>
      </div>
    </div>
  );
}
