"use client";
// 情報を読ませる商品カード（2026-12-17、まず /series/mejirushi だけで使う）。
//
// 従来の GachaMachine はガチャマシンの筐体を模していて、つまみと取り出し口でカードの約3分の1を使い、
// 商品名は11〜12pxの中央揃え、価格・種類は右下のバッジ、発売週は左上、メーカーは出ていなかった。
// 競合（gacha-island）のスマホ表示を見比べると、見やすさの差は装飾ではなく情報の並べ方だった:
//   - 画像の角に「何の商品か」のタグ
//   - 太字の商品名（2行まで）
//   - 発売／価格・種類を左揃えの表で揃える（指で流しながら比べられる）
//     競合はメーカー行も出しているが、買う人はメーカーで選ばない（どの店のどの台かで探す）ので外した。
//     行を減らしてカードを低くし、1画面に入る件数を増やすほうを取る（2026-12-17）
// 見た目（配色・ロゴ）はうちのまま、この並べ方だけを取り入れる。
// 上端の色帯（product.color）は筐体の名残として残し、一覧のリズムとブランドらしさを保つ。
//
// 画像の出し方（候補順・壊れたら次へ・srcset）は GachaMachine と同じ（lib/images.js）。
// GachaMachine にあった入場アニメーション（index×70ms遅れて表示）は入れない。
// 先頭の数枚まで遅れて出るので、そのぶんLCPが遅くなっていた。
import { useState, useEffect } from "react";
import Link from "next/link";
import NoImage from "./NoImage";
import { thumbSources, bandaiSrcSet } from "../lib/images";
import { isPopular } from "../lib/popularity";
import { genreOf, genreShortLabel } from "../lib/genre";
import Icon from "./Icon";
import { releaseLabel, releaseBadge } from "../lib/release";
import ReleaseBadge from "./ReleaseBadge";


// 画像に重ねるタグ。ブランドが分かればIP名、分からなければジャンル
function tagOf(product) {
  const b = product.brand;
  if (b && b !== "その他" && b !== "New" && b !== "キャラクター") return b;
  const g = genreOf(product);
  // 「その他」は何も言っていないのでタグを出さない
  return g === "other" ? null : genreShortLabel(g);
}

function priceText(product) {
  const price = typeof product.price === "number" && product.price > 0 ? `${product.price}円` : null;
  const types = product.types ? `全${product.types}種` : null;
  if (price && types) return `${price} / ${types}`;
  return price || types || "—";
}

// href を渡すと商品ページへのリンク（<a>）になる。渡さなければ従来どおり onClick でポップアップを開く。
// 2026-12-17: めじるしページはリンクにした（一覧から商品ページへのリンクが無く、検索エンジンから見て
// 商品ページが孤立していた・ユーザーもポップアップより商品ページを好んだ）。
// prefetch はしない: 一覧には140件以上並ぶので、画面に入るたびに先読みすると Vercel のリクエスト数が跳ねる
// （[[vercel-edge-requests-limit]]）。
// displayName: カードに出す名前（シリーズページでシリーズ名を縮めたもの）。無ければ商品名そのまま。
export default function ProductCard({ product, index, onClick, href, onNavigate, isFavorite = false, displayName }) {
  const hot = isPopular(product);
  const [imgStep, setImgStep] = useState(0);
  // 別商品が同じ枠に再利用されたら壊れ判定を持ち越さない
  useEffect(() => setImgStep(0), [product.img]);

  const imgSrc = thumbSources(product)[imgStep];
  const color = product.color || "#E8756D";

  const rows = [
    { k: "発売", v: releaseLabel(product) },
    { k: "価格", v: priceText(product) },
  ];

  const cardClass = "block w-full text-left bg-white rounded-xl overflow-hidden cursor-pointer transition-transform active:scale-[0.98] no-underline";
  const cardStyle = {
    border: "1px solid #E9E2D8",
    borderTop: `4px solid ${color}`,
    boxShadow: "0 2px 8px rgba(74,55,40,0.07)",
    WebkitTapHighlightColor: "transparent",
  };
  const body = renderBody();

  if (href) {
    return (
      <Link href={href} prefetch={false} onClick={() => onNavigate && onNavigate(product)} className={cardClass} style={cardStyle}>
        {body}
      </Link>
    );
  }

  return (
    // <button> の中に <dl>/<div> は置けないので、div にボタンの役割を持たせる
    <div
      role="button"
      tabIndex={0}
      onClick={() => onClick && onClick(product)}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && onClick) {
          e.preventDefault();
          onClick(product);
        }
      }}
      className={cardClass}
      style={cardStyle}
    >
      {body}
    </div>
  );

  function renderBody() {
    return (
      <>
      {/* 画像＋タグ */}
      <div className="relative bg-[#F9FAFB]">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={product.name}
            className="w-full block"
            {...(bandaiSrcSet(imgSrc)
              ? { srcSet: bandaiSrcSet(imgSrc), sizes: "(min-width: 768px) 200px, 45vw" }
              : {})}
            width={480}
            height={480}
            // 先頭4件はモバイル2列でほぼファーストビューに入るので先に読ませる（LCP）
            loading={index < 4 ? "eager" : "lazy"}
            decoding="async"
            onError={() => setImgStep((s) => s + 1)}
            style={{ aspectRatio: "1/1", objectFit: "cover", objectPosition: "top" }}
          />
        ) : (
          <div style={{ aspectRatio: "1/1" }}>
            <NoImage emojiSize={28} background="#F9FAFB" />
          </div>
        )}

        {tagOf(product) && (
        <span
          className="absolute top-1.5 right-1.5 max-w-[75%] truncate font-sans text-[10px] font-bold px-2 py-0.5 rounded-full"
          style={{ background: "rgba(255,255,255,0.92)", color: "#4A3728", border: `1px solid ${color}66` }}
        >
          {tagOf(product)}
        </span>
        )}
        {hot && (
          <span
            className="absolute top-1.5 left-1.5 font-sans text-[10px] font-bold px-1.5 py-0.5 rounded-md"
            style={{ background: "#E8756D", color: "#fff" }}
          >
            HOT
          </span>
        )}
        {releaseBadge(product) && (
          <ReleaseBadge label={releaseBadge(product)} className="absolute bottom-1.5 left-1.5" />
        )}
        {isFavorite && (
          <span className="absolute bottom-1.5 right-1.5 text-sm" style={{ filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.25))" }}>
            <Icon name="star" filled style={{ color: "#F5A623" }} />
          </span>
        )}
      </div>

      {/* 商品名（3行で揃えて、カードの高さを一定にする）。
          2026-12-18: 13pxの2行だと、スマホ幅（カード幅163px）でめじるし161件中41件が切れ、
          「アニマルver.2」のような見分けるための部分が消えていた。12pxの3行なら0件（実測）。
          カードは1枚あたり約14px高くなる */}
      <div className="px-2.5 pt-2">
        <div className="font-sans text-[12px] font-bold text-brand-text leading-snug line-clamp-3" style={{ minHeight: "4.125em" }}>
          {/* ProductName（区切りごとの inline-block）は中で折り返した行が line-clamp に数えられず3行以上はみ出すので、素の文字列で出す */}
          {displayName || product.name}
        </div>
      </div>

      {/* 発売／価格・種類 */}
      <dl className="mx-2.5 mt-1.5 mb-2.5 border border-[#EFE8DE] rounded-md overflow-hidden">
        {rows.map((r) => (
          <div key={r.k} className="flex text-[11px] leading-tight border-b border-[#EFE8DE] last:border-b-0">
            <dt className="shrink-0 w-[4.4em] px-1.5 py-1 bg-[#FBF8F3] text-brand-sub whitespace-nowrap">{r.k}</dt>
            <dd className="flex-1 min-w-0 px-1.5 py-1 text-brand-text truncate">{r.v}</dd>
          </div>
        ))}
      </dl>
      </>
    );
  }
}
