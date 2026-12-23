import products from "../data/products.json";
import blogPosts from "../data/blog-posts.json";
import { CHARACTERS, filterProductsByCharacter } from "../data/characters";
import { SERIES, filterProductsBySeries } from "../data/series";
import { getAllReleaseMonths, getReleaseYearMonth } from "../lib/release";
import { indexableProducts, indexableBlogPosts, isLowValueBrandPage } from "../lib/quality";
import { isConsolidated } from "../data/hub-canonical";
import { getArchiveSlugs } from "../components/IpArchive";
import { buildSeriesUpcoming } from "../lib/series-upcoming";
import shokugan from "../data/shokugan.json";
import { isPublishable as isPublishableShokugan, releaseMonths } from "../lib/shokugan";

import { AREAS, VERIFIED_AT as AREA_VERIFIED_AT } from "../data/areas";
import { rankByClicks, hasPopularity } from "../lib/popularity";
import { RANKING_LIMIT, RANKING_MIN_ITEMS } from "./ranking/config";

const BASE_URL = "https://gacha-now.net";

function latestCollectedAt(list) {
  const times = list
    .map((p) => new Date(p.collectedAt).getTime())
    .filter((t) => !Number.isNaN(t));
  return times.length ? new Date(Math.max(...times)) : new Date();
}

export default function sitemap() {
  // 古くなった「○月まとめ」など非常緑の記事はサイトマップから除外（noindexと同期）
  const blogPages = indexableBlogPosts(blogPosts).map((p) => ({
    url: `${BASE_URL}/blog/${p.slug}`,
    lastModified: new Date(p.publishedAt),
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  // 薄い長尾ページ（noindex対象）はサイトマップにも載せない
  const productPages = indexableProducts(products).map((p) => ({
    url: `${BASE_URL}/item/${p.id}`,
    lastModified: p.collectedAt ? new Date(p.collectedAt) : new Date(),
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  // 商品が少なく noindex にしているブランドは、サイトマップにも載せない
  // （載せるとnoindexページを自分で申告することになり矛盾する）
  // canonicalを別ハブに向けたページも同様に載せない（data/hub-canonical.js）
  // 掲載0件でも過去の発売分を載せているブランドは残す（components/IpArchive.jsx）
  const brandSlugs = [...new Set([...products.map((p) => p.brandSlug), ...getArchiveSlugs()])];
  const brandPages = brandSlugs
    .map((slug) => ({ slug, items: products.filter((p) => p.brandSlug === slug) }))
    .filter(({ items }) => !isLowValueBrandPage(items))
    .filter(({ slug }) => !isConsolidated("brand", slug))
    .map(({ slug, items }) => ({
      url: `${BASE_URL}/brand/${slug}`,
      lastModified: latestCollectedAt(items),
      changeFrequency: "weekly",
      priority: 0.6,
    }));

  const characterPages = CHARACTERS.map((c) => {
    const items = filterProductsByCharacter(products, c);
    if (items.length === 0) return null;
    // brand側を正規ページにしたキャラは申告しない（data/hub-canonical.js）
    if (isConsolidated("character", c.slug)) return null;
    return {
      url: `${BASE_URL}/character/${c.slug}`,
      lastModified: latestCollectedAt(items),
      changeFrequency: "weekly",
      priority: 0.7,
    };
  }).filter(Boolean);

  // 統合された側（canonicalが別ページを指す）は申告しない。brand/character と同じ扱い。
  const seriesPages = SERIES.filter((s) => !isConsolidated("series", s.slug)).map((s) => ({
    url: `${BASE_URL}/series/${s.slug}`,
    lastModified: latestCollectedAt(filterProductsBySeries(products, s)),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  // 歴代ページ（掲載終了分を含む一覧）。history: true のシリーズのみ存在する。
  // 掲載中の商品が入れ替わるたびに中身が増えるので lastModified は同じ基準でよい。
  const seriesHistoryPages = SERIES.filter(
    (s) => s.history && !isConsolidated("series", s.slug)
  ).map((s) => ({
    url: `${BASE_URL}/series/${s.slug}/history`,
    lastModified: latestCollectedAt(filterProductsBySeries(products, s)),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  // 発売予定ページ。upcoming: true かつ、実際に発売前の商品が残っているシリーズだけ。
  // 全部出し切ると page.jsx 側は404を返すので、申告だけ残ると404をsitemapに載せてしまう。
  const seriesUpcomingPages = SERIES.filter(
    (s) => s.upcoming && !isConsolidated("series", s.slug)
  )
    .filter((s) => buildSeriesUpcoming({ series: s, products }))
    .map((s) => ({
      url: `${BASE_URL}/series/${s.slug}/upcoming`,
      lastModified: latestCollectedAt(filterProductsBySeries(products, s)),
      changeFrequency: "weekly",
      priority: 0.6,
    }));

  // 食玩。掲載条件（紹介文と事実が揃っている）を満たすものだけ申告する。
  // ページ側も同じ条件で絞っているので、sitemapにだけ載って404になることはない。
  const publishableShokugan = shokugan.filter(isPublishableShokugan);
  const shokuganPages = publishableShokugan.length
    ? [
        {
          url: `${BASE_URL}/shokugan`,
          lastModified: latestCollectedAt(publishableShokugan),
          changeFrequency: "weekly",
          priority: 0.6,
        },
        ...releaseMonths(publishableShokugan).map((ym) => ({
          url: `${BASE_URL}/shokugan/release/${ym}`,
          lastModified: latestCollectedAt(
            publishableShokugan.filter((i) => i.releaseYm === ym)
          ),
          changeFrequency: "weekly",
          priority: 0.6,
        })),
        ...publishableShokugan.map((i) => ({
          url: `${BASE_URL}/shokugan/${i.id}`,
          lastModified: latestCollectedAt([i]),
          changeFrequency: "monthly",
          priority: 0.5,
        })),
      ]
    : [];

  const releasePages = getAllReleaseMonths(products).map((ym) => ({
    url: `${BASE_URL}/release/${ym}`,
    lastModified: latestCollectedAt(products.filter((p) => getReleaseYearMonth(p) === ym)),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  return [
    { url: BASE_URL, lastModified: new Date(), changeFrequency: "daily", priority: 1.0 },
    { url: `${BASE_URL}/about`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE_URL}/operator`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE_URL}/contact`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.3 },
    { url: `${BASE_URL}/privacy`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.2 },
    { url: `${BASE_URL}/blog`, lastModified: new Date(), changeFrequency: "daily", priority: 0.8 },
    // 探索の入口となる一覧ページ。トップから全件のリンクを外した分、
    // ここが brand/character/release 各ページへの主要な内部リンク元になる
    { url: `${BASE_URL}/series`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.5 },
    { url: `${BASE_URL}/character`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.5 },
    { url: `${BASE_URL}/brand`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.5 },
    { url: `${BASE_URL}/this-week`, lastModified: new Date(), changeFrequency: "daily", priority: 0.7 },
    { url: `${BASE_URL}/release`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.5 },
    // 人気ランキング。GA4実測が揃うまでは noindex なので載せない（app/ranking/layout.jsx と同じ条件）
    ...(hasPopularity() && rankByClicks(products, { limit: RANKING_LIMIT }).length >= RANKING_MIN_ITEMS
      ? [{ url: `${BASE_URL}/ranking`, lastModified: new Date(), changeFrequency: "daily", priority: 0.7 }]
      : []),
    // エリア別の専門店（店舗情報は手で確認した日付を lastModified にする）
    { url: `${BASE_URL}/area`, lastModified: new Date(AREA_VERIFIED_AT.iso), changeFrequency: "monthly", priority: 0.5 },
    ...AREAS.map((a) => ({
      url: `${BASE_URL}/area/${a.slug}`,
      lastModified: new Date(AREA_VERIFIED_AT.iso),
      changeFrequency: "weekly",
      priority: 0.6,
    })),
    ...blogPages,
    ...seriesPages,
    ...seriesHistoryPages,
    ...seriesUpcomingPages,
    ...shokuganPages,
    ...productPages,
    ...brandPages,
    ...characterPages,
    ...releasePages,
  ];
}
