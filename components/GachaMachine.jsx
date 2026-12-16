"use client";
import { useState, useEffect } from "react";
import NoImage from "./NoImage";
import ProductName from "./ProductName";
import { thumbSources, bandaiSrcSet } from "../lib/images";
import { isPopular } from "../lib/popularity";
import Icon from "./Icon";

export default function GachaMachine({ product, index, onClick, isFavorite = false }) {
  // HOT は GA4 実測の人気フラグ（データが無い間は従来の決め打ちブランド）
  const hot = isPopular(product);
  const [vis, setVis] = useState(false);
  const [pressed, setPressed] = useState(false);
  // 表示元は「自前生成の縮小版 → 仕入れ元CDNの元画像」の順。
  // 読めなかったら次の候補へ、尽きたらプレースホルダへ倒す（lib/images.js 参照）
  const [imgStep, setImgStep] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setVis(true), index * 70);
    return () => clearTimeout(t);
  }, [index]);

  // 別商品が同じ枠に再利用されたら壊れ判定を持ち越さない
  useEffect(() => setImgStep(0), [product.img]);

  const imgSrc = thumbSources(product)[imgStep];
  const color = product.color || "#E8756D";

  return (
    <div
      onClick={() => onClick && onClick(product)}
      onTouchStart={() => setPressed(true)}
      onTouchEnd={() => setPressed(false)}
      onTouchCancel={() => setPressed(false)}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onMouseLeave={() => setPressed(false)}
      className="block"
      style={{
        width: "100%", cursor: "pointer",
        opacity: vis ? 1 : 0,
        transform: vis ? (pressed ? "scale(0.97)" : "scale(1)") : "translateY(12px)",
        transition: pressed ? "transform 0.1s" : "all 0.4s cubic-bezier(0.34,1.56,0.64,1)",
        WebkitTapHighlightColor: "transparent",
      }}>

      {/* 筐体ボディ */}
      <div className="relative overflow-hidden"
        style={{
          background: `linear-gradient(90deg, rgba(0,0,0,0.06) 0%, rgba(255,255,255,0) 15%, rgba(255,255,255,0) 85%, rgba(0,0,0,0.07) 100%), linear-gradient(180deg, #FFFFFF 0%, ${color}10 55%, ${color}26 100%)`,
          borderRadius: "14px 14px 12px 12px",
          border: "2.5px solid #E5E7EB",
          boxShadow: pressed
            ? "inset 0 1px 0 rgba(255,255,255,0.7), 0 2px 5px rgba(74,55,40,0.10)"
            : "inset 0 1.5px 0 rgba(255,255,255,0.95), inset 0 -3px 6px rgba(74,55,40,0.06), 0 7px 16px rgba(74,55,40,0.15), 0 2px 5px rgba(74,55,40,0.08)",
          transition: "box-shadow 0.15s",
        }}>

        {/* 筐体トップライン（HOT時は太く＋パルス・ツヤ入り） */}
        <div style={{
          background: `linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 55%), linear-gradient(135deg, ${color}, ${color}CC)`,
          height: hot ? 7 : 5,
          borderRadius: "11px 11px 0 0",
          boxShadow: `inset 0 -1px 2px ${color}55`,
        }} />

        {/* カプセル窓（商品画像）— へこませて＋ガラス反射 */}
        <div className="mx-2 mt-1.5 pointer-events-none relative" style={{
          borderRadius: "8px",
          overflow: "hidden",
          border: "2px solid #E5E7EB",
          background: "#F9FAFB",
          boxShadow: "inset 0 2px 6px rgba(0,0,0,0.16), inset 0 -1px 2px rgba(0,0,0,0.05)",
        }}>
          {/* ガラスの反射 */}
          <div style={{
            position: "absolute", inset: 0, zIndex: 2, pointerEvents: "none",
            borderRadius: "8px",
            background: "linear-gradient(155deg, rgba(255,255,255,0.4) 0%, rgba(255,255,255,0.08) 30%, rgba(255,255,255,0) 45%)",
          }} />
          {imgSrc ? (
            // バンダイのCDNは解像度違いのURLを持つので srcset で渡し、
            // 表示幅に応じてブラウザに選ばせる（lib/images.js の bandaiSrcSet）。
            // 一覧カードの実表示は150〜200px程度なので多くの環境で m(11KB) が選ばれ、
            // 以前の自前サムネイル(480px webp・32KB)より軽くなる。
            <img src={imgSrc} alt={product.name} className="w-full block"
              {...(bandaiSrcSet(imgSrc)
                ? { srcSet: bandaiSrcSet(imgSrc), sizes: "(min-width: 768px) 200px, 45vw" }
                : {})}
              width={480} height={480}
              // 先頭4件はモバイル2列でほぼファーストビューに入る。
              // ここを遅延させるとLCPがそのぶん遅れるので先に読ませる。
              loading={index < 4 ? "eager" : "lazy"} decoding="async"
              onError={() => setImgStep((s) => s + 1)}
              style={{ aspectRatio: "1/1", objectFit: "cover", objectPosition: "top" }} />
          ) : (
            <NoImage emojiSize={28} background="#F9FAFB" />
          )}
        </div>

        {/* バッジ行（画像の外に配置） */}
        {(hot || product.releaseWeek) && (
          <div className="flex items-center gap-1 px-2 mt-1.5 pointer-events-none flex-wrap">
            {hot && (
              <span className="font-sans text-[10px] px-1.5 py-0.5 rounded-md animate-hot"
                style={{ background: "#E8756D", color: "#fff", letterSpacing: 0.5 }}>
                HOT
              </span>
            )}
            {/* 発売週は一覧で一番見られる情報なので 12px を下回らせない。
                HOTバッジは装飾なので 10px のままにしてある。 */}
            {product.releaseWeek && (
              <span className="font-sans text-xs px-1.5 py-0.5 rounded-md"
                style={{ background: "#FFF4E8", border: "1px solid #E5E7EB", color: "#6B5B4E" }}>
                {product.releaseWeek}
              </span>
            )}
          </div>
        )}

        {/* 商品名 */}
        <div className="px-2 pt-1.5 pointer-events-none" style={{ minHeight: 36 }}>
          <div className="font-sans text-xs text-brand-text text-center leading-[1.7] line-clamp-2">
            <ProductName name={product.name} />
          </div>
        </div>

        {/* 回すハンドル（丸＋横棒）+ お気に入り星 */}
        <div className="flex justify-center items-center pt-1 pb-0 pointer-events-none" style={{ position: "relative" }}>
          {/* お気に入り星（ハンドルの左） */}
          {isFavorite && (
            <span style={{
              position: "absolute",
              left: 10,
              fontSize: 12,
              color: "#F5A623",
              filter: "drop-shadow(0 1px 2px rgba(245,166,35,0.4))",
            }}><Icon name="star" filled /></span>
          )}
          <div style={{
            position: "relative", width: 36, height: 36,
            display: "flex", alignItems: "center", justifyContent: "center",
            transform: pressed ? "rotate(45deg)" : "rotate(0deg)",
            transition: "transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)",
          }}>
            {/* 中央の丸（枠線なし） */}
            <div style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: "#EAE0D5",
              boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
              position: "absolute",
              zIndex: 1,
            }} />
            {/* 横棒（丸と同じ幅） */}
            <div style={{
              width: 36,
              height: 8,
              borderRadius: 4,
              background: "#FFFFFF",
              border: "1.5px solid #D4C9BC",
              position: "absolute",
              zIndex: 2,
            }} />
          </div>
        </div>

        {/* 下段：取り出し口（左）+ 価格（右） */}
        <div className="flex items-start px-2 pb-2 pointer-events-none relative" style={{ height: 48 }}>

          {/* 左下：取り出し口（アーチ＋受け皿） */}
          <div style={{ width: 40 }}>
            {/* アーチ */}
            <div style={{
              width: 36,
              height: 28,
              borderRadius: "18px 18px 0 0",
              background: "#2A231C",
              boxShadow: "inset 0 3px 6px rgba(0,0,0,0.4)",
            }} />
            {/* 受け皿 */}
            <div style={{
              width: 40,
              height: 6,
              borderRadius: "0 0 4px 4px",
              background: "#D4C9BC",
              border: "1.5px solid #B8AD9E",
              borderTop: "none",
              marginLeft: -2,
            }} />
          </div>

          {/* 右：価格＋種類（product.color連動） */}
          <div className="flex-1 flex justify-end">
            <div style={{
              background: `linear-gradient(135deg, ${color}, ${color}DD)`,
              borderRadius: 6,
              padding: "4px 8px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 1,
              boxShadow: `0 2px 0 ${color}66`,
            }}>
              <span className="font-sans font-bold" style={{ color: "#FFFFFF", fontSize: 14, lineHeight: 1 }}>
                {product.price}円
              </span>
              {product.types ? (
                <span className="font-sans" style={{ color: "rgba(255,255,255,0.9)", fontSize: 9, lineHeight: 1 }}>
                  全{product.types}種
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
