import products from "../../data/products.json";
import { rankByClicks, hasPopularity, POPULARITY_WINDOW_DAYS } from "../../lib/popularity";
import { RANKING_LIMIT, RANKING_MIN_ITEMS } from "./config";

// データが揃うまで（GA4鍵の未設定・取得失敗）は中身の無いランキングになるので noindex にする。
// sitemap 側も同じ条件で出し分けている（app/sitemap.js）。
const ranked = rankByClicks(products, { limit: RANKING_LIMIT });
const ready = hasPopularity() && ranked.length >= RANKING_MIN_ITEMS;

export const metadata = {
  title: "ガチャガチャ人気ランキング【毎日更新】いま注目のカプセルトイ | ガチャなう",
  description: `直近${POPULARITY_WINDOW_DAYS}日にガチャなうから通販サイトでよくチェックされたガチャガチャ（カプセルトイ）のランキング。いま買いたい人が多い商品を価格・種類数つきで毎日更新。`,
  alternates: { canonical: "https://gacha-now.net/ranking" },
  robots: ready ? undefined : { index: false, follow: true },
};

export default function RankingLayout({ children }) {
  const itemListLd = ready
    ? {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: "ガチャガチャ人気ランキング",
        numberOfItems: ranked.length,
        itemListElement: ranked.slice(0, 20).map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `https://gacha-now.net/item/${p.id}`,
          name: p.name,
        })),
      }
    : null;
  return (
    <>
      {itemListLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListLd) }} />
      )}
      {children}
    </>
  );
}
