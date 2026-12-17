// 商品の「発売中／新作／発売予定」判定と並び替え。
// もとは app/page.jsx（トップ）の中にあった。/series/mejirushi にもトップと同じ
// 状態タブを付けるため（2026-12-16）、両方が同じ判定を使うようここへ切り出した。
// 中身はトップにあったものから変えていない。
import { getReleaseYearMonth } from "./release.js";
import { comparePopularity, hasPopularity, clicksOf, viewsOf } from "./popularity.js";

// 2026-12-18: 以前は月の数字だけで比べていて、年をまたぐと壊れていた。
// 12月に「3月 下旬」（2027年3月）を 3 < 12 で「発売中」にしてしまい、
// バンダイ予約売り場の来年分17件が「発売中」タブに入っていた（発売予定タブは1件）。
// 年は lib/release.js の getReleaseYearMonth（収集日に近い年）で補う。
export function getStatus(product) {
  const rw = product.releaseWeek || "未定";
  if (rw === "発売中") return "available";
  if (rw === "未定") return "upcoming";
  const idx = releaseMonthIndex(product);
  if (idx === null) return "new";
  const now = new Date();
  const nowIdx = now.getFullYear() * 12 + (now.getMonth() + 1);
  if (idx < nowIdx) return "available";
  if (idx === nowIdx) return "new";
  return "upcoming";
}

export function releaseWeekToNum(str) {
  if (!str || str === "未定") return 8888;
  const m = str.match(/(\d+)月/);
  const w = str.match(/第(\d+)週/);
  const d = str.match(/(\d+)日/);
  const month = m ? parseInt(m[1]) : 99;
  if (w) return month * 100 + parseInt(w[1]);
  if (d) return month * 100 + Math.ceil(parseInt(d[1]) / 7);
  return month * 100 + 9;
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

// 「発売中」としか分からない商品どうしは、収集日が新しい順に並べる。
// releaseWeek が「発売中」の商品はめじるしで9割あり（[[release-week-shape]]）、
// ここで差が付かないと新着順にしても実質は元データの並びのままになる。
function collectedKey(product) {
  return product.collectedAt ? Date.parse(product.collectedAt) || 0 : 0;
}

export function sortProducts(list, tab) {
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

// 新着順（シリーズページ用）。鮮度グループ → 発売月 → 収集日。人気は混ぜない。
export function sortByNewest(list) {
  return [...list].sort((a, b) => {
    const aT = freshnessTier(a);
    const bT = freshnessTier(b);
    if (aT !== bT) return aT - bT;
    const aK = releaseSortKey(a);
    const bK = releaseSortKey(b);
    if (aK !== bK) return aT === 1 ? aK - bK : bK - aK;
    return collectedKey(b) - collectedKey(a);
  });
}

// 人気順（シリーズページ用）。通販へ飛んだ人数 → 閲覧した人数 → 新着。
// 人気フラグ（上位6%）だけだと143件中10件ほどしか差が付かないので、実数で並べる。
// ランキング（/ranking）と同じ物差し（lib/popularity.js の rankByClicks）。
export function sortByPopular(list) {
  if (!hasPopularity()) return sortByNewest(list).sort((a, b) => comparePopularity(a, b));
  return sortByNewest(list).sort(
    (a, b) => clicksOf(b.id) - clicksOf(a.id) || viewsOf(b.id) - viewsOf(a.id)
  );
}

// バンダイ予約売り場の予約を今も受け付けているか（scripts/collect.js collectFromBandaiPreorder）。
// 締切日（preorderDeadline, YYYY-MM-DD・日本時間の23:59まで）を過ぎたら false。
export function isPreorderOpen(product) {
  if (!product || !product.preorderUrl || !product.preorderDeadline) return false;
  const jstToday = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  return product.preorderDeadline >= jstToday;
}

// 「12/23」形式（予約締切の表示用）
export function preorderDeadlineLabel(product) {
  const d = product && product.preorderDeadline;
  if (!d) return "";
  const [, m, day] = d.split("-");
  return `${Number(m)}/${Number(day)}`;
}
