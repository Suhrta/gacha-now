"use client";
import { useEffect, useRef, useState } from "react";

/**
 * 食玩の商品画像。楽天の画像を直リンクしているので、店舗が画像を消すと404になる
 * （2026-12-22 時点で128件中2件）。壊れアイコンを見せず fallback に切り替える。
 */
export default function ShokuganImage({ src, alt, className, lazy = false, fallback }) {
  const ref = useRef(null);
  const [failed, setFailed] = useState(!src);

  // 画像の失敗がReactの準備より先に起きると onError が呼ばれないので、表示後に一度確かめる
  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, []);

  if (failed) return fallback;

  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      width={400}
      height={400}
      loading={lazy ? "lazy" : undefined}
      decoding="async"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
