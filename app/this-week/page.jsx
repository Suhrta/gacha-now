import Link from "next/link";
import products from "../../data/products.json";
import Footer from "../../components/Footer";
import Breadcrumb from "../../components/Breadcrumb";
import ThisWeekList from "./ThisWeekList";
import { getThisWeekRange, isReleasingThisWeek } from "../../lib/release";
import { sortProducts } from "../../lib/product-status";

// 週が替わるので、ビルド時の固定にせず1時間ごとに作り直す
export const revalidate = 3600;

const fmtDay = (d) => `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;

function rangeInfo() {
  const { start, end } = getThisWeekRange();
  const f = fmtDay;
  return {
    label: `${f(start)}〜${f(end)}`,
    startYm: `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}`,
    nextYm: (() => {
      const n = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
      return `${n.getUTCFullYear()}-${String(n.getUTCMonth() + 1).padStart(2, "0")}`;
    })(),
    startMonth: start.getUTCMonth() + 1,
  };
}

export function generateMetadata() {
  const { label } = rangeInfo();
  return {
    title: `今週発売のガチャガチャ新作（${label}）| ガチャなう`,
    description: `${label}に発売のガチャガチャ・カプセルトイ新作をまとめました。価格・種類数・発売週つきで毎日更新。今週の新作をチェックしよう。`,
    alternates: { canonical: "https://gacha-now.net/this-week" },
  };
}

export default function ThisWeekPage() {
  const { label, startYm, nextYm, startMonth } = rangeInfo();
  const items = sortProducts(
    products.filter((p) => isReleasingThisWeek(p)),
    "new"
  );
  const nextRange = getThisWeekRange(new Date(), 1);
  const nextLabel = `${fmtDay(nextRange.start)}〜${fmtDay(nextRange.end)}`;
  const nextItems = sortProducts(
    products.filter((p) => isReleasingThisWeek(p, new Date(), 1)),
    "new"
  );
  const chip =
    "px-3 py-1.5 bg-white border border-cream-border rounded-full text-xs text-brand-text no-underline hover:border-brand-accent transition-colors";

  return (
    <>
      <header className="bg-cream border-b-2 border-cream-border px-4 pt-4 pb-3">
        <div className="text-center mt-2">
          <h1 className="m-0 font-normal">
            <span className="block font-pixel text-[12px] text-brand-accent animate-float">
              今週発売のガチャガチャ
            </span>
            <span className="block font-pixel text-[10px] text-brand-sub mt-1">
              新作 {label}
            </span>
          </h1>
        </div>
      </header>

      <main className="px-2.5 pt-3 pb-20 relative" style={{ minHeight: "calc(100vh - 120px)" }}>
        <Breadcrumb items={[{ name: "ホーム", href: "/" }, { name: "今週発売" }]} />

        <p className="text-xs text-brand-sub leading-relaxed mb-3 px-1 relative z-[1]">
          {label}に発売のガチャガチャ・カプセルトイ新作{items.length > 0 ? `${items.length}件` : ""}をまとめました。価格・種類数・発売週つきで毎日更新中。発売週が特定できないものは含めていません。
        </p>

        {items.length > 0 ? (
          <>
            <div className="font-pixel text-[10px] text-brand-sub mb-2.5 px-1 relative">
              {items.length}けん
            </div>
            <ThisWeekList items={items} />
          </>
        ) : (
          <div className="text-center py-10 text-brand-sub text-xs leading-[2] relative z-[1]">
            今週の新作はまだ登録されていません。
            <br />
            <Link href={`/release/${nextYm}`} className="text-brand-accent font-bold">
              来週以降の発売予定はこちら
            </Link>
          </div>
        )}

        {nextItems.length > 0 && (
          <section className="mt-8 relative z-[1]">
            <h2 className="text-sm font-bold text-brand-text mb-1 px-1">
              来週発売のガチャガチャ（{nextLabel}）
            </h2>
            <div className="font-pixel text-[10px] text-brand-sub mb-2.5 px-1 relative">
              {nextItems.length}けん
            </div>
            <ThisWeekList items={nextItems} />
          </section>
        )}

        <section className="mt-10 px-1 relative z-[1]">
          <h2 className="text-sm font-bold text-brand-text mb-3">ほかの発売時期から探す</h2>
          <div className="flex flex-wrap gap-2">
            <Link href={`/release/${startYm}`} className={chip}>{startMonth}月の発売一覧</Link>
            <Link href={`/release/${nextYm}`} className={chip}>来月の発売一覧</Link>
            <Link href="/release" className={chip}>発売月から探す</Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
