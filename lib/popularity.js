// 商品の人気スコア。元データは scripts/fetch-popularity.js が GA4 から日次で取る
// data/popularity.json（直近14日の receipt_view / affiliate_click をした人数。回数ではない）。
//
// 用途が2つあり、指標を使い分けている:
//
// 1. トップの並び替え（鮮度グループ内で先に出す「人気」の旗）→ ctrScore と views
//    「表示された人のうち何割が買いに行ったか」。生の閲覧数で並べると、上にある商品ほど
//    見られて更に上に残るループになる（2026-07-22の計画で決めた方針）。
//    閲覧が少ない商品は全体平均に寄せる（PRIOR_VIEWS 件ぶんの仮データを足す）ので、
//    「3回見られて2回クリック」のような偶然が上に来ない。新作は全体平均から始まる。
//
// 2. /ranking ページ・いま買える人気ガチャ → clicks（通販サイトへ飛んだ人数）
//    当初は閲覧数で並べたが、2026-11-29の実測で HUNTER×HUNTER めじるし（直近7日で
//    閲覧49・クリック20＝見た人の41%が買いに行った）が閲覧数だと2位止まりだった。
//    閲覧数は「探しに来た人の数」で、いま買いたい熱さはクリック数のほうに出る。
//    発売前の商品はまだクリックが付かないので、そちらは閲覧数（rankByViews）で見る。
//
// データが空（GA4鍵の未設定・取得失敗）の間は hasPopularity() が false を返し、
// 呼び出し側は従来の hot 判定に戻る。
import data from "../data/popularity.json";

const ITEMS = data.items || {};
const TOTAL_VIEWS = data.totals?.views || 0;
const TOTAL_CLICKS = data.totals?.clicks || 0;
const BASE_CTR = TOTAL_VIEWS > 0 ? TOTAL_CLICKS / TOTAL_VIEWS : 0;
const PRIOR_VIEWS = 20;

export const POPULARITY_UPDATED_AT = data.updatedAt || null;
export const POPULARITY_WINDOW_DAYS = data.windowDays || 14;

export function hasPopularity() {
  return TOTAL_VIEWS > 0;
}

export function viewsOf(id) {
  return ITEMS[id]?.[0] || 0;
}

export function clicksOf(id) {
  return ITEMS[id]?.[1] || 0;
}

export function ctrScore(id) {
  const [views, clicks] = ITEMS[id] || [0, 0];
  return (clicks + PRIOR_VIEWS * BASE_CTR) / (views + PRIOR_VIEWS);
}

// 「人気」フラグ。従来の hot（brand.js で決め打ちの4ブランド）の置き換え。
// スコアで全順位を付けず、上位だけを旗にしてグループ内では発売順を残す。理由:
//  - 発売予定の商品はまだ買えないのでクリック率が0近くになり、見られるほど沈む
//  - 全順位で並べると「発売が近い順」「新しい順」が消えて、一覧として読みにくくなる
// 旗が立つのは「クリック率の上位」か「閲覧数の上位」のどちらか（それぞれ TOP_SHARE）。前者が買われる商品、
// 後者が発売前でも注目されている商品を拾う。
// 各6%（2026-11-29実測で631商品→各38件、和集合で40〜75件）。従来の hot は781件中77件（約10%）で、
// 旗の多さをそこに揃えている。多すぎるとバッジの意味が薄れる。
const TOP_SHARE = 0.06;
const POPULAR = (() => {
  if (!hasPopularity()) return new Set();
  const ids = Object.keys(ITEMS);
  const n = Math.max(1, Math.round(ids.length * TOP_SHARE));
  const byCtr = ids
    .filter((id) => ITEMS[id][0] >= PRIOR_VIEWS)
    .sort((a, b) => ctrScore(b) - ctrScore(a))
    .slice(0, n);
  const byViews = [...ids].sort((a, b) => viewsOf(b) - viewsOf(a)).slice(0, n);
  return new Set([...byCtr, ...byViews]);
})();

export function isPopular(product) {
  return hasPopularity() ? POPULAR.has(product.id) : !!product.hot;
}

// 同じ鮮度グループ内での比較。0 を返したら呼び出し側で発売順などの次のキーに進む。
export function comparePopularity(a, b) {
  return (isPopular(a) ? 0 : 1) - (isPopular(b) ? 0 : 1);
}

// 通販へ飛んだ人数の多い順（同数なら閲覧した人数の多い順）。minClicks 未満は外す
export function rankByClicks(list, { limit = 30, minClicks = 2 } = {}) {
  return list
    .filter((p) => clicksOf(p.id) >= minClicks)
    .sort((a, b) => clicksOf(b.id) - clicksOf(a.id) || viewsOf(b.id) - viewsOf(a.id))
    .slice(0, limit);
}

// 閲覧数の多い順（発売前の商品用）。minViews 未満は外す（ほぼ見られていない商品を「ランキング」に載せない）
export function rankByViews(list, { limit = 30, minViews = 5 } = {}) {
  return list
    .filter((p) => viewsOf(p.id) >= minViews)
    .sort((a, b) => viewsOf(b.id) - viewsOf(a.id))
    .slice(0, limit);
}
