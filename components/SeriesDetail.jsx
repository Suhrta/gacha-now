"use client";
// シリーズ詳細ページの本体（旧 app/series/[slug]/page.jsx）。
//
// クライアント側に置いているのは商品カードの開閉（ReceiptPaper）と、
// browse シリーズの絞り込み（状態・ジャンル・並び替え・検索）のため。
// 構造化データは app/series/[slug]/page.jsx（サーバー側）が出す。
// もともと layout.jsx が出していたが、layout は /series/[slug]/history にも
// 適用されるため、歴代ページに「シリーズの新作ItemList」と
// 「シリーズページを現在地とするパンくず」が混入していた。
//
// ── 2026-12-16: browse シリーズ（いまは めじるし だけ）をトップ並みにした ──
// /series/mejirushi はGoogleからのクリックの約7割を受けるサイトの本体だが、
// ファーストビューが「とは？」と歴代・発売予定・今月・飾り方の導線カード4枚で埋まり、
// 商品が出てくるのはその後だった。絞り込みも無かった。
// そこで browse のときは:
//   上: 検索・状態タブ（すべて／今月の新作／発売予定／発売中）・ジャンル・並び替え → 一覧
//   下: 今月発売の週別・歴代などへの導線（小さいボタン列）・とは？・近いシリーズ・解説
// 導線は消していない（ページ内のリンクとして残る）ので、歴代・発売予定ページへの内部リンクは変わらない。
// ジャンルはブランドを6つに束ねたもの（lib/genre.js に、ブランドで絞らない理由）。
// 並びはトップと同じもの（lib/product-status.js）。状態タブの判定は 2026-12-18 から
// 下の matchesStatus（発売予定ページ・下の「発売予定 N件」と同じ isReleased）に揃えた。
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import GachaMachine from "./GachaMachine";
import ProductCard from "./ProductCard";
import ReleaseBadge from "./ReleaseBadge";
import ProductThumb from "./ProductThumb";
import { rankByClicks } from "../lib/popularity";
import ReceiptPaper from "./ReceiptPaper";
import Footer from "./Footer";
import Breadcrumb from "./Breadcrumb";
import FilterTabs from "./FilterTabs";
import AdUnit, { useInFeedGrid } from "./AdUnit";
import { HubLead, HubDetails } from "./HubInfo";
import products from "../data/products.json";
import { browsableSeries, getSeriesBySlug, filterProductsBySeries, filterKinProducts } from "../data/series";
import { sortByNewest, sortByPopular } from "../lib/product-status";
import { genreOf, genreCounts } from "../lib/genre";
import { isReleased, getReleaseYearMonth, releaseLabel, releaseBadge } from "../lib/release";
import { stripLeadingNote } from "../lib/hub-info";
import Icon from "./Icon";

// 近いシリーズ欄の計測。トップの hub_click と同じイベント名で、placement で区別する。
function trackRelatedClick(from, to) {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", "hub_click", {
    category: "series",
    link_url: `/series/${to}`,
    placement: `series_related_${from}`,
  });
}

// 絞り込みが実際に使われているかの計測。使われないUIならファーストビューから外すため
function trackFilter(slug, kind, value) {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", "series_filter", { series: slug, kind, value });
}

const STATUS_TABS = [
  { key: "all", label: "すべて" },
  { key: "new", label: "今月の新作" },
  { key: "upcoming", label: "発売予定" },
  { key: "available", label: "発売中" },
];

const ALL_GENRES = "すべて";

// 状態タブの判定（browse のみ）。
// 以前はトップと同じ getStatus（月で3つに分ける）を使っていて、「発売予定」タブ（来月以降）と
// 一覧下の「発売予定 N件」・/series/[slug]/upcoming（まだ売り場に無いもの＝今月の発売前も含む）で
// 件数が食い違っていた。ここでは「発売予定」「発売中」を isReleased で二分し、
// 「今月の新作」は今月発売のもの（発売前・発売済みの両方）とする。今月分は2つのタブに重なる。
function thisMonthYm() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
function matchesStatus(p, key) {
  if (key === "upcoming") return !isReleased(p);
  if (key === "available") return isReleased(p);
  if (key === "new") return getReleaseYearMonth(p) === thisMonthYm();
  return true;
}

// 新着順のときに一覧を区切る発売時期。sortByNewest の並び（今月 → 来月以降 → 未定 → 発売済み）で
// 同じ時期が連続するので、前のカードとキーが変わったところに見出しを入れる。
function releaseGroupOf(p) {
  const rw = p.releaseWeek || "未定";
  if (rw === "発売中") return { key: "available", label: "発売中" };
  const ym = getReleaseYearMonth(p);
  if (!ym) return { key: "undated", label: "発売時期 未定" };
  return { key: `${ym}|${rw}`, label: releaseLabel(p), badge: releaseBadge(p) };
}

// カードに出す名前。シリーズ名（めじるしアクセサリー）はページの文脈で分かるので「めじるし」に縮め、
// 頭の【限定再販】などの但し書きも落とす。2行に収まらず「アニマルver.3」のような
// 見分けるための部分が切れていた（2026-12-18）。全文は商品ページと画像の alt にある。
function cardName(name) {
  return stripLeadingNote(name).replace(/めじるしアクセサリー/g, "めじるし").replace(/\s{2,}/g, " ").trim();
}

// 歴代・発売予定・今月・飾り方への導線。browse では一覧の下に小さく並べる。
function SeriesLinks({ slug, series, name, historyTotal, upcomingTotal, monthLineup, compact }) {
  const links = [];
  // 「歴代」「過去」意図のクエリは約1,270表示ある（lib/series-history.js）。
  if (series && series.history && historyTotal) {
    links.push({ href: `/series/${slug}/history`, label: `歴代の${name}を見る（掲載終了分ふくむ全${historyTotal}件）`, short: `歴代 全${historyTotal}件` });
  }
  // 「発売予定」「販売予定」意図のクエリは約2,000表示ある（lib/series-upcoming.js）。
  if (series && series.upcoming && upcomingTotal) {
    links.push({ href: `/series/${slug}/upcoming`, label: `これから出る${name}を見る（発売予定${upcomingTotal}件）`, short: `発売予定 ${upcomingTotal}件を時期別に` });
  }
  // 「11月 めじるしアクセサリー」など月別クエリの答え（lib/series-month.js）。
  if (monthLineup) {
    links.push({ href: "#this-month", anchor: true, label: `${monthLineup.month}月発売の${name}${monthLineup.total}件を発売週ごとに見る`, short: `${monthLineup.month}月発売 ${monthLineup.total}件` });
  }
  if (series && series.guide) {
    links.push({ href: series.guide.url, label: series.guide.label, short: "使い方・飾り方" });
  }
  if (links.length === 0) return null;

  if (compact) {
    return (
      <nav aria-label={`${name}のほかの一覧`} className="relative z-[1] mt-6">
        <h2 className="text-sm font-bold text-brand-text mb-2 px-1">{name}をもっと見る</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {links.map((l) => {
            const cls = "flex items-center gap-1.5 px-3 py-2.5 bg-white border-2 border-brand-accent rounded-xl no-underline hover:bg-cream-dark transition-colors";
            const inner = (
              <>
                <span className="text-[11px] font-bold text-brand-text leading-snug">{l.short}</span>
              </>
            );
            return l.anchor ? (
              <a key={l.href} href={l.href} title={l.label} className={cls}>{inner}</a>
            ) : (
              <Link key={l.href} href={l.href} title={l.label} className={cls}>{inner}</Link>
            );
          })}
        </div>
      </nav>
    );
  }

  return links.map((l, i) => {
    const cls = `relative z-[1] flex items-center gap-2 ${i === links.length - 1 ? "mb-4" : "mb-3"} px-4 py-3 bg-white border-2 border-brand-accent rounded-xl no-underline hover:bg-cream-dark transition-colors`;
    const inner = (
      <>
        <span className="text-xs font-bold text-brand-text leading-snug">{l.label}</span>
        <span className="text-brand-accent text-sm shrink-0 ml-auto">{l.anchor ? "↓" : "→"}</span>
      </>
    );
    return l.anchor ? (
      <a key={l.href} href={l.href} className={cls}>{inner}</a>
    ) : (
      <Link key={l.href} href={l.href} className={cls}>{inner}</Link>
    );
  });
}

function MonthLineup({ name, monthLineup }) {
  if (!monthLineup) return null;
  return (
    <section
      id="this-month"
      className="relative z-[1] mt-6 bg-white rounded-xl border-2 border-cream-border p-4 scroll-mt-4"
    >
      <h2 className="text-sm font-bold text-brand-text mb-1">
        {monthLineup.month}月発売の{name}（{monthLineup.total}件）
      </h2>
      <p className="text-[11px] text-brand-sub leading-relaxed mb-3">
        {monthLineup.month}月に発売される{name}を、メーカー公表の発売週ごとにまとめています。
        店舗への入荷は前後することがあります。
      </p>
      {monthLineup.groups.map((g) => (
        <div key={g.timing} className="mb-3 last:mb-0">
          <h3 className="text-xs font-bold text-brand-text mb-1">
            {monthLineup.month}月 {g.timing}
            <span className="text-brand-sub font-normal ml-2">{g.items.length}件</span>
          </h3>
          <ul>
            {g.items.map((p) => (
              <li key={p.id} className="text-[11px] leading-relaxed py-0.5 border-b border-dotted border-cream-border last:border-b-0">
                <Link href={`/item/${p.id}`} className="text-brand-text no-underline hover:text-brand-accent">
                  {p.name}
                </Link>
                {typeof p.price === "number" && p.price > 0 ? (
                  <span className="text-brand-sub ml-1">¥{p.price}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export default function SeriesDetail({ historyTotal = null, upcomingTotal = null, monthLineup = null }) {
  const { slug } = useParams();
  const [selected, setSelected] = useState(null);
  const [statusTab, setStatusTab] = useState("all");
  const [genre, setGenre] = useState(ALL_GENRES);
  const [sort, setSort] = useState("new");
  const [query, setQuery] = useState("");
  const { isBandAt, firstBandAt } = useInFeedGrid();

  // browse のカードは商品ページへのリンク。商品ページから戻ったとき、絞り込みとスクロール位置を
  // 元に戻す（戻ると一覧が初期状態で組み直され、ブラウザの位置復元だけでは別の商品の位置になるため）。
  // カードを押した瞬間の状態を sessionStorage に置き、次にこのページが開いたときに1回だけ使う。
  const restoreKey = `series-browse:${slug}`;
  const pendingScroll = useRef(null);
  const saveBrowseState = () => {
    try {
      sessionStorage.setItem(restoreKey, JSON.stringify({ statusTab, genre, sort, query, y: window.scrollY, t: Date.now() }));
    } catch {}
  };
  useEffect(() => {
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(restoreKey) || "null");
      sessionStorage.removeItem(restoreKey);
    } catch {}
    if (!saved || Date.now() - saved.t > 30 * 60 * 1000) return;
    setStatusTab(saved.statusTab || "all");
    setGenre(saved.genre || ALL_GENRES);
    setSort(saved.sort || "new");
    setQuery(saved.query || "");
    pendingScroll.current = saved.y || 0;
  }, [restoreKey]);
  useEffect(() => {
    if (pendingScroll.current == null) return;
    const y = pendingScroll.current;
    pendingScroll.current = null;
    // 絞り込みを反映した一覧が描かれてから戻す
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
  });

  const series = getSeriesBySlug(slug);
  const items = series ? filterProductsBySeries(products, series) : [];
  const name = series ? series.name : decodeURIComponent(slug);
  const intro = series ? series.intro : null;
  const browse = !!(series && series.browse);
  const kinItems = browse ? sortByNewest(filterKinProducts(products, series)) : [];
  // めじるしの人気TOP10（直近14日の通販クリック数。/ranking と同じ指標）。5件未満なら出さない
  const rankTop = browse ? rankByClicks(items, { limit: 10 }) : [];
  const others = browsableSeries().filter((s) => s.slug !== slug);
  const related = series && series.related
    ? series.related
        .map((r) => getSeriesBySlug(r))
        .filter(Boolean)
        .map((s) => ({ ...s, count: filterProductsBySeries(products, s).length }))
        .filter((s) => s.count > 0)
    : [];

  // ジャンルのタブは「ラベル（件数）」の文字列で持つ（FilterTabs が文字列で選択を管理するため）
  const genreTabs = useMemo(() => (browse ? genreCounts(items) : []), [browse, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const genreTabLabels = [ALL_GENRES, ...genreTabs.map((g) => `${g.label}（${g.count}）`)];
  const genreKeyOfLabel = (label) => {
    const i = genreTabLabels.indexOf(label) - 1;
    return i >= 0 ? genreTabs[i].key : null;
  };

  const statusCounts = useMemo(() => {
    const c = { all: items.length, new: 0, upcoming: 0, available: 0 };
    if (browse) items.forEach((p) => { ["new", "upcoming", "available"].forEach((k) => { if (matchesStatus(p, k)) c[k] += 1; }); });
    return c;
  }, [browse, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const visibleStatusTabs = STATUS_TABS.filter((t) => t.key === "all" || statusCounts[t.key] > 0);

  let shown = items;
  if (browse) {
    if (statusTab !== "all") shown = shown.filter((p) => matchesStatus(p, statusTab));
    const gk = genreKeyOfLabel(genre);
    if (gk) shown = shown.filter((p) => genreOf(p) === gk);
    const q = query.trim().toLowerCase();
    if (q) shown = shown.filter((p) => p.name.toLowerCase().includes(q) || (p.brand || "").toLowerCase().includes(q));
    shown = sort === "popular" ? sortByPopular(shown) : sortByNewest(shown);
  }

  const filtering = statusTab !== "all" || genre !== ALL_GENRES || !!query.trim();
  // 人気TOP10は「何も絞っていない一覧」でだけ出す（絞り込み中に別の商品が割り込むと邪魔）
  const showRanking = browse && rankTop.length >= 5 && !filtering;
  // 他メーカー欄も絞り込みには連動しないので、絞り込み中は出さない（結果が46件増えたように見えていた）
  const showKin = kinItems.length > 0 && !filtering;

  // 発売時期の見出し（新着順のときだけ。人気順では時期が入り混じるので付けない）
  const groups = browse && sort === "new" ? shown.map(releaseGroupOf) : null;
  const groupCounts = {};
  if (groups) groups.forEach((g) => { groupCounts[g.key] = (groupCounts[g.key] || 0) + 1; });

  const resetFilters = () => {
    setStatusTab("all");
    setGenre(ALL_GENRES);
    setQuery("");
  };

  const linkProps = { slug, series, name, historyTotal, upcomingTotal, monthLineup };

  return (
    <>
      <header className="bg-cream border-b-2 border-cream-border px-4 pt-4 pb-3">
        <div className="text-center mt-2">
          <h1 className="animate-float">
            <span className="block font-pixel text-[12px] text-brand-accent">{name}</span>
            <span className="block font-pixel text-[10px] text-brand-sub mt-1">シリーズ 新作・全種一覧</span>
          </h1>
        </div>
      </header>

      <main className="px-2.5 pt-3 pb-20 relative" style={{ minHeight: "calc(100vh - 120px)" }}>
        {/* browse は情報を読ませるカード（ProductCard）なので、文字の後ろがうるさくなるドット柄は敷かない */}
        {!browse && (
          <div className="absolute inset-0 pointer-events-none opacity-50"
            style={{ backgroundImage: "radial-gradient(circle, #F0E6D6 1px, transparent 1px)", backgroundSize: "20px 20px" }} />
        )}

        <Breadcrumb items={[{ name: "ホーム", href: "/" }, { name: "シリーズ特集", href: "/series" }, { name: name }]} />

        {browse ? (
          <div className="relative z-[1]">
            {/* 検索 */}
            <div className="bg-white rounded-full border border-cream-border pl-3 pr-1 py-1 flex items-center gap-1.5 min-w-0 mb-3">
              <Icon name="search" className="text-brand-sub" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onBlur={() => query.trim() && trackFilter(slug, "search", query.trim())}
                placeholder={`${name}をキャラ名でさがす`}
                className="flex-1 min-w-0 bg-transparent outline-none text-sm text-brand-text py-1.5"
                style={{ border: "none" }}
              />
              {query && (
                <button
                  onClick={() => setQuery("")}
                  className="text-brand-sub cursor-pointer bg-transparent border-none px-2 shrink-0"
                  aria-label="検索クリア"
                >
                  ✕
                </button>
              )}
            </div>

            {/* 状態タブ（トップと同じ判定） */}
            <div className="flex flex-nowrap gap-1 overflow-x-auto overflow-y-hidden touch-pan-x mb-3 border-b border-cream-border">
              {visibleStatusTabs.map((tab) => {
                const active = statusTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => { setStatusTab(tab.key); trackFilter(slug, "status", tab.key); }}
                    className={`shrink-0 px-3 py-2.5 text-sm whitespace-nowrap transition-colors cursor-pointer bg-transparent border-b-2 -mb-px ${
                      active
                        ? "text-brand-text font-bold border-brand-accent"
                        : "text-brand-sub hover:text-brand-text border-transparent"
                    }`}
                  >
                    {tab.label}
                    <span className="ml-1 text-[11px] font-normal text-brand-sub">{statusCounts[tab.key]}</span>
                  </button>
                );
              })}
            </div>

            {/* ジャンル */}
            {genreTabs.length > 1 && (
              <div className="mb-2">
                <FilterTabs
                  brands={genreTabLabels}
                  selected={genre}
                  onSelect={(g) => { setGenre(g); trackFilter(slug, "genre", genreKeyOfLabel(g) || "all"); }}
                />
              </div>
            )}

            {/* 件数と並び替え */}
            <div className="flex items-center justify-between gap-2 mb-2.5 px-1">
              <div className="font-sans text-xs text-brand-sub">{shown.length}件 ── タップで詳しく！</div>
              <div className="flex shrink-0 rounded-full border border-cream-border bg-white overflow-hidden" role="group" aria-label="並び替え">
                {[{ key: "new", label: "新着順" }, { key: "popular", label: "人気順" }].map((o) => (
                  <button
                    key={o.key}
                    onClick={() => { setSort(o.key); trackFilter(slug, "sort", o.key); }}
                    aria-pressed={sort === o.key}
                    className={`px-3 py-1 text-[11px] cursor-pointer border-none transition-colors ${
                      sort === o.key ? "bg-brand-accent text-white font-bold" : "bg-transparent text-brand-sub"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            <HubLead name={name} items={items} intro={intro} />
            <SeriesLinks {...linkProps} />
            <div className="font-pixel text-[10px] text-brand-sub mb-2.5 px-1 relative">{items.length}けん</div>
          </>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 relative z-[1]">
          {shown.map((p, i) => (
            // browse は絞り込みで中身が入れ替わるので、トップと同じく位置で持つ（app/page.jsx に理由）
            <Fragment key={browse ? i : p.id}>
              {isBandAt(i) && <AdUnit name="inFeed" className="col-span-full my-2" insClass="min-h-[280px] md:min-h-[120px]" />}
              {/* 人気TOP10。絞り込み・検索をしていないときだけ、一覧の7件目の前（スマホで3段目）に横スクロールで出す。
                  一覧の頭に置くと最初の商品が押し下がる（12/16に約550px→300pxへ上げた）ので避けた */}
              {browse && i === 6 && showRanking && (
                <section className="col-span-full my-2 rounded-xl px-3 pt-3 pb-2" style={{ background: "#FFF8E6", border: "1px solid #F2E2B8" }}>
                  <div className="flex items-baseline justify-between mb-2">
                    <h2 className="m-0 text-sm font-bold text-brand-text">人気TOP10</h2>
                    <Link href="/ranking" className="text-xs text-brand-sub no-underline whitespace-nowrap">ランキングをもっと見る →</Link>
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-2" style={{ scrollbarWidth: "thin" }}>
                    {rankTop.map((p, r) => (
                      <Link key={p.id} href={`/item/${p.id}`} prefetch={false} onClick={saveBrowseState}
                        className="relative shrink-0 w-[108px] no-underline">
                        <span className="absolute -top-1 -left-1 z-[2] min-w-[22px] h-[22px] px-1 flex items-center justify-center rounded-full text-[11px] font-bold"
                          style={{ background: ["#E0A100", "#9AA3AD", "#B87333"][r] || "#FFFFFF", color: r < 3 ? "#fff" : "#6B5B4E", border: r < 3 ? "none" : "1px solid #E5DCCB" }}>
                          {r + 1}
                        </span>
                        <ProductThumb product={p} className="w-full aspect-square object-cover rounded-lg bg-cream-dark" />
                        <div className="mt-1 text-[11px] font-bold text-brand-text leading-snug line-clamp-2">{p.name}</div>
                      </Link>
                    ))}
                  </div>
                </section>
              )}
              {groups && (i === 0 || groups[i].key !== groups[i - 1].key) && (
                <h2 className="col-span-full flex items-center gap-2 m-0 mt-2 first:mt-0 px-1 pb-1 text-sm font-bold text-brand-text border-b border-cream-border">
                  {groups[i].label}
                  {groups[i].badge && <ReleaseBadge label={groups[i].badge} />}
                  <span className="text-[11px] font-normal text-brand-sub">{groupCounts[groups[i].key]}件</span>
                </h2>
              )}
              {browse
                ? <ProductCard product={p} index={i} href={`/item/${p.id}`} onNavigate={saveBrowseState} displayName={cardName(p.name)} />
                : <GachaMachine product={p} index={i} onClick={setSelected} />}
            </Fragment>
          ))}
        </div>

        {items.length === 0 && (
          <div className="text-center py-10 text-brand-sub font-pixel text-[11px] leading-[2.2]">
            このシリーズの<br />しんさくは まだ ないよ
          </div>
        )}

        {browse && items.length > 0 && shown.length === 0 && (
          <div className="text-center py-10 text-brand-sub font-sans text-sm leading-[2.2] relative z-[1]">
            条件に合う{name}は見つからなかったよ<br />
            <button
              onClick={resetFilters}
              className="mt-2 px-4 py-1.5 bg-white border-2 border-brand-accent rounded-full text-xs font-bold text-brand-accent cursor-pointer"
            >
              絞り込みを解除する
            </button>
          </div>
        )}

        {/* 掲載が少なくて帯を挟む行が無いページ。ここだけグリッドの直下に落とす */}
        {shown.length > 0 && shown.length <= firstBandAt && <AdUnit name="inFeed" />}

        {/* 他メーカーの同じ種類のチャーム（data/series.js の kin に理由） */}
        {showKin && (
          <section id="kin" className="relative z-[1] mt-8 scroll-mt-4">
            <h2 className="text-sm font-bold text-brand-text mb-1 px-1">
              {series.kin.title}（{kinItems.length}件）
            </h2>
            <p className="text-[11px] text-brand-sub leading-relaxed mb-2.5 px-1">{series.kin.note}</p>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
              {kinItems.map((p, i) => (
                <ProductCard key={p.id} product={p} index={i} href={`/item/${p.id}`} onNavigate={saveBrowseState} />
              ))}
            </div>
          </section>
        )}

        {browse && (
          <>
            <SeriesLinks {...linkProps} compact />
            <MonthLineup name={name} monthLineup={monthLineup} />
            <div className="mt-6">
              <HubLead name={name} items={items} intro={intro} />
            </div>
          </>
        )}

        {related.length > 0 && (
          <section className="relative z-[1] mt-6">
            <h2 className="text-sm font-bold text-brand-text mb-1 px-1">{name}が好きな人に人気のシリーズ</h2>
            <p className="text-[11px] text-brand-sub mb-2 px-1">バッグやポーチに付けられる、近いタイプのガチャです。</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {related.map((s) => (
                <Link
                  key={s.slug}
                  href={`/series/${s.slug}`}
                  onClick={() => trackRelatedClick(slug, s.slug)}
                  className="block bg-white border border-cream-border rounded-lg p-3 no-underline hover:border-brand-accent transition-colors"
                >
                  <span className="block text-xs font-bold text-brand-text">
                    {s.name}
                    <span className="text-brand-sub font-normal ml-1.5">いま{s.count}件</span>
                  </span>
                  {s.intro && (
                    <span className="block text-[11px] text-brand-sub leading-relaxed mt-1 line-clamp-2">{s.intro}</span>
                  )}
                </Link>
              ))}
            </div>
          </section>
        )}

        {!browse && <MonthLineup name={name} monthLineup={monthLineup} />}

        <HubDetails name={name} items={items} intro={intro} extraFaq={series ? series.faq : null} />

        {/* 一覧を見終わって「次を探す」文脈。カードのグリッドが続くページなので
            グリッド型のネイティブ広告が馴染む。ラベルはGoogleが枠内に描く */}
        <AdUnit name="multiplex" format="autorelaxed" label="" minHeight={320} />

        <section className="mt-10 px-1 relative z-[1]">
          <h2 className="text-sm font-bold text-brand-text mb-3">ほかのシリーズ特集</h2>
          <div className="flex flex-wrap gap-2">
            {others.map((s) => (
              <Link
                key={s.slug}
                href={`/series/${s.slug}`}
                className="px-3 py-1.5 bg-white border border-cream-border rounded-full text-xs text-brand-text no-underline hover:border-brand-accent transition-colors"
              >
                {s.name}
              </Link>
            ))}
          </div>
        </section>
      </main>

      <Footer />

      {selected && <ReceiptPaper product={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
