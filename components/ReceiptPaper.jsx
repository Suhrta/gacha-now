"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import NoImage from "./NoImage";
import { rakutenSearchUrl, amazonSearchUrl, amazonQuery } from "../lib/affiliate";
import { getStatus, isPreorderOpen, preorderDeadlineLabel } from "../lib/product-status";
import ProductName from "./ProductName";
import ShareButtons from "./ShareButtons";
import ExpandableText from "./ExpandableText";
import Icon from "./Icon";
import ReleaseBadge from "./ReleaseBadge";
import { releaseLabel, releaseBadge } from "../lib/release";

// rakuten-links.json はコンプセットバッジ表示にのみ使うため遅延読み込みする
// （初回レシート表示時に非同期チャンクとして取得。初期バンドルには含めない）
let rakutenLinksCache = null;

// レシートの紙。上下のギザギザは紙そのものを mask で切り抜く（2026-12-17）。
// 以前は上下に三角形の帯画像を並べていて、帯と本体の継ぎ目に線が出る・影が四角いまま・
// 幅が16pxで割り切れないと端の歯が欠ける、と粗く見えていた。
// mask で切ると歯は常に左右対称に並び、親の drop-shadow が歯の形に沿って落ちる。
const PAPER = "#FFFFFF";
const TOOTH = 12; // 歯の幅(px)。高さはその半分
const tearMask = [
  `conic-gradient(from 135deg at top, #0000, #000 1deg 89deg, #0000 90deg) top / ${TOOTH}px 51% repeat-x`,
  `conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) bottom / ${TOOTH}px 51% repeat-x`,
].join(", ");
const paperStyle = {
  background: PAPER,
  WebkitMask: tearMask,
  mask: tearMask,
  paddingTop: TOOTH / 2,
  paddingBottom: TOOTH / 2,
};

/* 店舗検索URLを生成 */
function getShopSearchUrl(product) {
  if (!product.sourceUrl) return null;

  // バンダイ: 商品別店舗マップ（jan_codeから先頭13桁を取得）
  if (product.sourceUrl.includes("gashapon.jp")) {
    const janMatch = product.sourceUrl.match(/jan_code=(\d{13})/);
    if (janMatch) {
      return `https://gashapon.jp/shop/gplus_list.php?product_code=${janMatch[1]}`;
    }
    return "https://gashapon.jp/shop/gplus.php";
  }

  // タカトミ: 商品詳細ページ内に「この商品の取扱店舗」ボタンがある
  if (product.sourceUrl.includes("takaratomy-arts.co.jp")) {
    return product.sourceUrl;
  }

  return null;
}

/* GA4 アフィリエイトクリック計測（RakutenLinks と同一イベント名・パラメータ） */
function trackAffiliateClick(affiliate, intent, product) {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  window.gtag("event", "affiliate_click", {
    affiliate,
    link_intent: intent,
    item_id: product.id,
    item_name: product.name,
    item_brand: product.brand,
    search_query: product.name,
    value: product.price || 0,
    currency: "JPY",
  });
}

/* 画像ギャラリーコンポーネント（スワイプ + タップ両対応） */
function ImageSwiper({ images, name }) {
  const [current, setCurrent] = useState(0);
  const [validImages, setValidImages] = useState([images[0]]);
  const [checked, setChecked] = useState(false);
  // 実際に表示して失敗したURL。1枚目は事前検証せず楽観的に描画する（正常な大多数の
  // 表示を遅らせないため）ので、壊れていた場合はここに入れてプレースホルダへ倒す。
  const [failed, setFailed] = useState(() => new Set());
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const touchDeltaX = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const containerRef = useRef(null);

  // バンダイの連番画像を順次読み込み確認
  useEffect(() => {
    if (images.length <= 1) { setChecked(true); return; }
    let cancelled = false;
    const confirmed = [images[0]];
    const checkImages = async () => {
      for (let i = 1; i < images.length; i++) {
        if (cancelled) break;
        const ok = await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve(true);
          img.onerror = () => resolve(false);
          img.src = images[i];
        });
        if (ok) confirmed.push(images[i]);
        else break;
      }
      if (!cancelled) {
        setValidImages([...confirmed]);
        setChecked(true);
      }
    };
    checkImages();
    return () => { cancelled = true; };
  }, [images]);

  const markFailed = useCallback((src) => {
    setFailed((prev) => {
      if (prev.has(src)) return prev;
      const next = new Set(prev);
      next.add(src);
      return next;
    });
  }, []);

  const displayImages = validImages.filter((src) => !failed.has(src));
  const validCount = displayImages.length;

  // 壊れた画像を除いた結果、現在位置が範囲外になることがある
  useEffect(() => {
    if (current > validCount - 1) setCurrent(Math.max(0, validCount - 1));
  }, [current, validCount]);

  const handleTouchStart = useCallback((e) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    touchDeltaX.current = 0;
    setDragging(true);
  }, []);

  const handleTouchMove = useCallback((e) => {
    if (!dragging) return;
    const deltaX = e.touches[0].clientX - touchStartX.current;
    const deltaY = e.touches[0].clientY - touchStartY.current;
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 10) {
      e.preventDefault();
    }
    touchDeltaX.current = deltaX;
    setDragOffset(deltaX);
  }, [dragging]);

  const handleTouchEnd = useCallback((e) => {
    setDragging(false);
    const absDelta = Math.abs(touchDeltaX.current);

    if (absDelta > 50) {
      if (touchDeltaX.current < -50 && current < validCount - 1) {
        setCurrent((p) => p + 1);
      } else if (touchDeltaX.current > 50 && current > 0) {
        setCurrent((p) => p - 1);
      }
    } else if (absDelta < 10) {
      if (validCount > 1 && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const x = (e.changedTouches?.[0]?.clientX || 0) - rect.left;
        if (x > rect.width / 2) {
          setCurrent((p) => Math.min(p + 1, validCount - 1));
        } else {
          setCurrent((p) => Math.max(p - 1, 0));
        }
      }
    }
    setDragOffset(0);
  }, [current, validCount]);

  const handleClick = useCallback((e) => {
    if (validCount <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (x > rect.width / 2) {
      setCurrent((p) => Math.min(p + 1, validCount - 1));
    } else {
      setCurrent((p) => Math.max(p - 1, 0));
    }
  }, [validCount]);

  // 全滅（仕入れ元CDN障害など）→ 壊れアイコンではなく案内を出す
  if (validCount === 0) {
    return (
      <div className="rounded-lg overflow-hidden mb-2">
        <NoImage />
      </div>
    );
  }

  if (validCount <= 1 && checked) {
    return (
      <div className="rounded-lg overflow-hidden mb-2">
        <img src={displayImages[0]} alt={name} className="w-full block"
          onError={() => markFailed(displayImages[0])}
          style={{ aspectRatio: "1/1", objectFit: "cover", objectPosition: "top" }} />
      </div>
    );
  }

  return (
    <div className="mb-2 relative">
      <div
        ref={containerRef}
        className="rounded-lg overflow-hidden relative cursor-pointer"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={handleClick}
        style={{ touchAction: "pan-y" }}
      >
        <div
          className="flex"
          style={{
            transform: `translateX(calc(-${current * 100}% + ${dragging ? dragOffset : 0}px))`,
            transition: dragging ? "none" : "transform 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94)",
          }}
        >
          {displayImages.map((src, i) => (
            <div key={src} className="w-full shrink-0">
              <img
                src={src}
                alt={`${name} ${i + 1}`}
                className="w-full block"
                draggable={false}
                onError={() => markFailed(src)}
                style={{ aspectRatio: "1/1", objectFit: "cover", objectPosition: "top", userSelect: "none" }}
              />
            </div>
          ))}
        </div>

        {current === 0 && validCount > 1 && !dragging && (
          <div className="absolute right-0 top-0 bottom-0 w-8 pointer-events-none"
            style={{ background: "linear-gradient(to left, rgba(255,253,248,0.6), transparent)" }} />
        )}

        {validCount > 1 && (
          <>
            {current > 0 && (
              <div className="absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none font-sans text-[16px]"
                style={{ color: "rgba(0,0,0,0.2)" }}>‹</div>
            )}
            {current < validCount - 1 && (
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none font-sans text-[16px]"
                style={{ color: "rgba(0,0,0,0.2)" }}>›</div>
            )}
          </>
        )}

        {validCount > 1 && (
          <div className="absolute top-2 right-2 font-sans text-[8px] px-1.5 py-0.5 rounded-md pointer-events-none"
            style={{ background: "rgba(0,0,0,0.45)", color: "#fff" }}>
            {current + 1}/{validCount}
          </div>
        )}
      </div>

      {validCount > 1 && validCount <= 12 && (
        <div className="flex justify-center gap-1 mt-1.5">
          {displayImages.map((_, i) => (
            <div key={i} className="rounded-full transition-all duration-200"
              style={{
                width: i === current ? 14 : 5, height: 5,
                background: i === current ? "#E8756D" : "#E0D6C8",
                borderRadius: i === current ? 3 : "50%",
              }} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function ReceiptPaper({ product, onClose, isPage = false, isFavorite = false, onToggleFavorite }) {
  const [show, setShow] = useState(isPage);
  const [compset, setCompset] = useState(null);

  useEffect(() => {
    if (!isPage) requestAnimationFrame(() => setShow(true));
  }, [isPage]);

  // レシート表示を計測（affiliate_click の分母 = CTR算出用）
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.gtag !== "function") return;
    window.gtag("event", "receipt_view", {
      view_type: isPage ? "page" : "modal",
      item_id: product.id,
      item_name: product.name,
      item_brand: product.brand,
    });
  }, [product.id, product.name, product.brand, isPage]);

  // コンプセット取扱バッジ用データ（実在検証済みの rakuten-links.json を遅延取得）
  useEffect(() => {
    let cancelled = false;
    const apply = (data) => {
      if (!cancelled) setCompset((data && data[product.id] && data[product.id].compset) || null);
    };
    if (rakutenLinksCache) {
      apply(rakutenLinksCache);
    } else {
      import("../data/rakuten-links.json")
        .then((m) => { rakutenLinksCache = m.default || m; apply(rakutenLinksCache); })
        .catch(() => {});
    }
    return () => { cancelled = true; };
  }, [product.id]);

  // モーダル表示中は背景スクロールをロック
  useEffect(() => {
    if (isPage) return;
    const scrollY = window.scrollY;
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.position = "";
      document.body.style.top = "";
      document.body.style.width = "";
      document.body.style.overflow = "";
      window.scrollTo(0, scrollY);
    };
  }, [isPage]);

  const close = () => {
    if (!onClose) return;
    setShow(false);
    setTimeout(onClose, 250);
  };

  // 予約売り場から拾った商品は、gashapon.jp にまだ載っていない（店舗マップも公式ページも「見つかりません」）。
  // 予約受付中のあいだは店舗検索を出さず、公式リンクは予約売り場へ向ける
  const preorderOpen = isPreorderOpen(product);
  const shopUrl = preorderOpen ? null : getShopSearchUrl(product);
  const officialUrl = preorderOpen ? product.preorderUrl : product.sourceUrl;
  const images = product.images && product.images.length > 0
    ? product.images
    // 画像を取り込んでいない商品（エスケイジャパン等）は、楽天の商品画像があればそれを出す
    : [product.img || product.rakutenThumb].filter(Boolean);

  const placement = isPage ? "receipt_page" : "receipt_modal";
  // 発売ステータスに合わせてCTA文言を変える（買えるか？という不安に答える）
  // 横並びで幅が狭いので短く
  const rakutenLabel = getStatus(product) === "upcoming" ? "楽天で予約を見る" : "楽天で在庫を見る";

  const clampStyle = isPage
    ? undefined
    : { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" };

  const closeBtn = onClose && (
    <button
      onClick={close}
      aria-label="閉じる"
      className="shrink-0 flex items-center justify-center w-8 h-8 rounded-full border-0 cursor-pointer"
      style={{ background: "#F4EFE8", color: "#8A7A6B", fontSize: 14, lineHeight: 1 }}
    >
      ✕
    </button>
  );

  // 商品ページでは商品名を h1 にする（2026-12-17 まで商品ページに h1 が無かった）
  // スマホ用とPC用の商品名は両方HTMLに入る（CSSで片方を隠す）ので、h1 はスマホ側の1つだけにする
  const NameTag = isPage ? "h1" : "div";

  // モバイル: タイトル横に✕（縦スペース節約）
  const nameRowMobile = (
    <div className={`flex items-start gap-2 ${isPage ? "mb-3" : "mb-1.5"}`}>
      <NameTag className={`m-0 flex-1 font-sans font-bold text-brand-text leading-snug ${isPage ? "text-lg" : "text-[15px]"}`} style={clampStyle}>
        <ProductName name={product.name} />
      </NameTag>
      {closeBtn}
    </div>
  );

  // PC: ✕を右上の独立行にし、一段下からタイトル（右カラムに余白があるため）
  const nameRowDesktop = (
    <div className="mb-2">
      {closeBtn && <div className="flex justify-end">{closeBtn}</div>}
      <div
        className={`m-0 font-sans font-bold text-brand-text leading-snug ${isPage ? "text-xl" : "text-base"} ${onClose ? "mt-1" : ""}`}
        style={clampStyle}
      >
        <ProductName name={product.name} />
      </div>
    </div>
  );

  const receiptContent = (
    // 商品ページ（isPage）は紙に見せず、白地の記事として並べる（2026-12-17）。
    // ページの中にポップアップ用の紙を置くと二重の枠に見えていた。購入ボタンもページでは
    // 下の通販欄（components/RakutenLinks.jsx）にまとめるので、下の購入バーは出さない。
    <div className="w-full flex flex-col min-h-0" style={isPage ? undefined : paperStyle}>
      <div className={`w-full min-h-0 ${isPage ? "" : "px-4 pt-3 pb-3 md:px-6 md:pt-4 md:pb-4"}`} style={isPage ? undefined : { overflowY: "auto" }}>
        {/* モバイル: 商品名を最上部に（CTAまでの視線距離を短縮） */}
        <div className="md:hidden">{nameRowMobile}</div>

        <div className="md:flex md:flex-row md:gap-5">
          {/* 左カラム: 画像 */}
          <div className="md:w-[300px] lg:w-[360px] md:shrink-0">
            {/* 画像ギャラリー */}
            {images.length > 0 ? (
              <ImageSwiper images={images} name={product.name} />
            ) : (
              <div className="rounded-lg overflow-hidden mb-2">
                <div className="w-full flex items-center justify-center" style={{ aspectRatio: "1/1", background: "#FFF8F0" }}>
                  <div className="text-center px-2">
                    <Icon name="lock" size={28} className="text-brand-sub" />
                    <div className="font-sans text-[10px] md:text-xs text-brand-sub mt-1.5 leading-[1.7]">
                      画像は公式サイトで<br/>ご確認ください
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>

          {/* 右カラム: 情報 */}
          <div className="md:flex-1 mt-2 md:mt-0">
            {/* 商品名（デスクトップ・✕は上段） */}
            <div className="hidden md:block">{nameRowDesktop}</div>

            {/* 要点（発売・価格と種類・サイズ）を画像の直下に。
                2026-12-17: 以前は紹介文の下に10pxの縦リストで置いていて、開いた最初の画面に価格しか入らなかった。
                買うか決めるための情報なので、紹介文より先に、読める大きさで出す。
                サイズは収集元の公式ページから取れた商品だけ（scripts/official-info.js）。
                対象年齢は出さない（ガチャはほぼ全部15才以上で、選ぶ材料にならない）。項目は2〜3個なので1行に並べる */}
            {(() => {
              const facts = [
                { l: "発売", v: releaseLabel(product), badge: releaseBadge(product), sub: preorderOpen ? `予約は${preorderDeadlineLabel(product)}まで` : null },
                { l: "価格", v: [product.price ? `¥${product.price}` : null, product.types ? `全${product.types}種` : null].filter(Boolean).join(" / ") || "—" },
                ...(product.size ? [{ l: "サイズ", v: product.size }] : []),
              ];
              return (
                <dl className={`grid ${facts.length === 3 ? "grid-cols-3" : "grid-cols-2"} gap-x-3 m-0 mb-3 py-1`} style={{ borderTop: "1px solid #EEE7DD", borderBottom: "1px solid #EEE7DD" }}>
                  {facts.map((r) => (
                    <div key={r.l} className="py-1.5">
                      <dt className="font-sans text-[10px] md:text-[11px]" style={{ color: "#A39382" }}>{r.l}</dt>
                      <dd className="m-0 font-sans text-sm font-bold text-brand-text leading-snug">
                        {r.v}
                        {r.badge && <ReleaseBadge label={r.badge} className="ml-1.5 align-[2px]" />}
                      </dd>
                      {r.sub && <dd className="m-0 font-sans text-[11px] font-bold" style={{ color: "#B45309" }}>{r.sub}</dd>}
                    </div>
                  ))}
                </dl>
              );
            })()}

            {/* 説明文は1つだけ表示する。
                公式紹介文とAI生成文を併記したところ、同じことを2回言っていて
                読み手には区別がつかなかったため統合した（2026-08-07）。
                公式があればそれを使う（一次情報で事実として強い）。無い商品は AI生成文にフォールバックする。
                なお meta description には常に AI生成文（product.description）を使う
                （公式文をそのまま meta に入れるとメーカー公式サイトと重複するため）。
                色付きの枠はやめ、3行で畳む（公式文は最大551字ある）。 */}
            {(product.officialDescription || product.description) && (
              <div className="mb-3">
                <ExpandableText
                  lines={3}
                  className="font-sans text-xs md:text-sm"
                  style={{ color: "#6B5B4E", lineHeight: 1.75 }}
                >
                  {product.officialDescription || product.description}
                </ExpandableText>
                {product.officialDescription && (
                  <div className="font-sans text-[10px] mt-1 text-right" style={{ color: "#A89880" }}>
                    出典: {(product.source || "メーカー").replace(/(公式|予約)$/, "")}公式サイト
                  </div>
                )}
              </div>
            )}

            {/* ラインナップ（収録内容）。
                キャラクター名が入るため「○○ ガチャ」級の検索面をこのページが持てる。
                掲載しているメーカーが限られるので、取れている商品だけ表示する。 */}
            {isPage && product.lineup?.length > 0 && (
              <div className="mb-3 pt-2.5" style={{ borderTop: "1px solid #EFE6DA" }}>
                <h2 className="font-sans font-bold text-xs md:text-sm mb-1.5" style={{ color: "#6B5B4E" }}>
                  ラインナップ全{product.lineup.length}種
                </h2>
                <ul className="font-sans text-xs md:text-sm m-0 pl-0 list-none" style={{ color: "#6B5B4E", lineHeight: 1.9 }}>
                  {product.lineup.map((name) => (
                    <li key={name} className="flex gap-1.5">
                      <span style={{ color: "#C9B79C" }}>◆</span>
                      <span>{name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 商品ページでは「店舗を探す」をボタンにする（2026-12-18）。
                小リンク行の12pxの文字で、すぐ下の通販欄（PR）より目立たず見落とされていた。
                ガチャは店頭で回すものなので、通販より先にこちらを出す */}
            {isPage && shopUrl && (
              <a href={shopUrl} target="_blank" rel="noopener noreferrer"
                title={product.sourceUrl && product.sourceUrl.includes("takaratomy-arts.co.jp") ? "ページ内「この商品の取扱店舗」から検索" : undefined}
                className="flex items-center justify-center gap-1.5 mt-3 py-2.5 rounded-lg font-sans text-[13px] font-bold no-underline"
                style={{ border: "1.5px solid #4F7F61", color: "#4F7F61", background: "#FFFFFF" }}>
                <Icon name="store" />置いているお店を探す
              </a>
            )}

            {/* お気に入り・店舗・共有・公式サイト（最下部の小リンク1行）。店舗検索も独立ボタンをやめてここへ。
                閉じるは商品名の横の✕と背景タップで足りるのでここには置かない */}
            <div className="flex items-center justify-center flex-wrap gap-x-5 gap-y-1 mt-3">
              {onToggleFavorite && (
                <button
                  onClick={(e) => { e.stopPropagation(); onToggleFavorite(product.id); }}
                  className="bg-transparent border-0 p-0 cursor-pointer font-sans text-xs"
                  style={{ color: isFavorite ? "#D4910A" : "#9B8978" }}
                >
                  <Icon name="star" filled={isFavorite} className="mr-1" />{isFavorite ? "お気に入り済み" : "お気に入り"}
                </button>
              )}
              {!isPage && shopUrl && (
                <a href={shopUrl} target="_blank" rel="noopener noreferrer"
                  title={product.sourceUrl && product.sourceUrl.includes("takaratomy-arts.co.jp") ? "ページ内「この商品の取扱店舗」から検索" : undefined}
                  className="no-underline font-sans text-xs" style={{ color: "#4F7F61" }}>
                  <Icon name="store" className="mr-1" />店舗を探す
                </a>
              )}
              <ShareButtons product={product} placement={placement} variant="link" />
              {officialUrl && (
                <a href={officialUrl} target="_blank" rel="noopener noreferrer"
                  className="no-underline font-sans text-xs" style={{ color: "#9B8978" }}>
                  <Icon name="external" className="mr-1" />公式サイト
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 購入CTAバー（モーダルではスクロール位置によらず常時表示）。商品ページでは通販欄に任せる */}
      {!isPage && (
      <div className="w-full shrink-0 px-4 pt-2.5 pb-3 md:px-6" style={{ borderTop: "1px solid #EEE7DD" }}>
        {compset && (
          <div className="font-sans text-[11px] md:text-xs text-center mb-1.5" style={{ color: "#B45309" }}>
            ダブりなし{product.types ? `全${product.types}種` : ""}コンプセットの取扱あり
          </div>
        )}
        {/* 楽天とAmazonを1行に並べ、高さを半分にする（2026-12-17）。
            縦積みの立体ボタン2つでモーダルの約4分の1を常に使っていた。
            主役は楽天のまま（幅3:2・赤）。Amazonが出せない商品は楽天が全幅になる */}
        <div className="flex gap-2">
          <a href={rakutenSearchUrl(product.name, placement)}
            target="_blank" rel="nofollow sponsored noopener"
            onClick={() => trackAffiliateClick("rakuten", placement, product)}
            className="flex-[3] block py-2.5 md:py-3 rounded-lg font-sans text-[13px] md:text-base font-bold text-white text-center no-underline"
            style={{ background: "#D60000" }}>
            {rakutenLabel}
          </a>
          {amazonSearchUrl(amazonQuery(product.name, product.brand)) && (
            <a href={amazonSearchUrl(amazonQuery(product.name, product.brand))}
              target="_blank" rel="nofollow sponsored noopener"
              onClick={() => trackAffiliateClick("amazon", placement, product)}
              className="flex-[2] block py-2.5 md:py-3 rounded-lg font-sans text-[13px] md:text-base font-bold text-center no-underline"
              style={{ background: "#FFA41C", color: "#2E1A00" }}>
              Amazon
            </a>
          )}
        </div>
      </div>
      )}

    </div>
  );

  if (isPage) {
    // 商品ページでは下に続く通販枠・関連ガチャ（max-w-2xl px-4）と左右の端をそろえる
    return (
      <div className="max-w-2xl mx-auto pt-3 pb-2 px-4 w-full">
        {receiptContent}
      </div>
    );
  }

  return (
    <div onClick={close}
      className="fixed inset-0 z-[100] flex items-center justify-center py-3 transition-all duration-250"
      style={{
        background: show ? "rgba(74,55,40,0.6)" : "rgba(74,55,40,0)",
        backdropFilter: "blur(4px)", WebkitBackdropFilter: "blur(4px)",
      }}>
      <div onClick={(e) => e.stopPropagation()}
        className="w-[calc(100%-20px)] max-w-[480px] md:max-w-[680px] lg:max-w-[760px] flex flex-col max-h-[90vh] md:max-h-[88vh]"
        style={{
          filter: "drop-shadow(0 10px 28px rgba(40,28,18,0.35))",
          transform: show ? "scaleY(1) scaleX(1)" : "scaleY(0) scaleX(0.8)",
          opacity: show ? 1 : 0, transformOrigin: "top center",
          transition: "transform 0.3s cubic-bezier(0.34,1.56,0.64,1), opacity 0.2s",
        }}>
        {receiptContent}
      </div>
    </div>
  );
}
