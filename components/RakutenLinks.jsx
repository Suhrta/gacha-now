"use client";
import { useEffect, useRef, useState } from "react";
import { rakutenSearchUrl, amazonSearchUrl, amazonQuery } from "../lib/affiliate";
import { getStatus, isPreorderOpen, preorderDeadlineLabel } from "../lib/product-status";

/**
 * 商品ページの「通販で探す」欄。購入導線はここ1か所にまとめる。
 *
 * 2026-12-17: 以前は上のレシートに「楽天で在庫を見る／Amazon」、その下の別枠に
 * 「全種コンプセットを探す／Amazonでコンプセットを探す」と、目的の違う大きなボタンが
 * 説明なしに4つ縦に並んでいた。競合（gacha-island）の「目的別」の並べ方にならい、
 *   1個だけ探す / 全種セットで探す / 予約を探す
 * を行ごとに分け、各行で楽天とAmazonを横に並べる。
 *
 * links は data/rakuten-links.json の当該商品エントリ（無い商品もある）:
 *   { compset?: {q,count}, preorder?: {q,count} }
 * compset・preorder のクエリはビルド時に楽天APIで実在を確認済み（0件・無関係のリンクを出さない）。
 *
 * 計測: GA4 affiliate_click。link_intent と楽天の計測IDは以前と同じ値を使う
 * （1個だけ = receipt_page、セット = compset/item_compset、予約 = preorder/item_preorder）。
 * 変更前後のクリック率をそのまま比べられるようにするため。
 */
export default function RakutenLinks({ product, links }) {
  const track = (affiliate, intent, query) => {
    if (typeof window === "undefined" || typeof window.gtag !== "function") return;
    window.gtag("event", "affiliate_click", {
      affiliate,
      link_intent: intent,
      item_id: product.id,
      item_name: product.name,
      item_brand: product.brand,
      search_query: query,
      value: product.price || 0,
      currency: "JPY",
    });
  };

  const compset = links && links.compset;
  // 予約は発売前の商品だけ（発売後に「予約」を出すと誤解を招く）
  const preorder = links && links.preorder && getStatus(product) === "upcoming" ? links.preorder : null;

  const singleAmazonQ = amazonQuery(product.name, product.brand);
  const compsetAmazonQ = amazonQuery(product.name, product.brand, "compset");

  const rows = [
    {
      key: "single",
      label: "1個だけ探す",
      note: "推しのキャラだけ欲しいとき",
      rakuten: { href: rakutenSearchUrl(product.name, "receipt_page"), intent: "receipt_page", q: product.name },
      amazon: singleAmazonQ && amazonSearchUrl(singleAmazonQ) ? { href: amazonSearchUrl(singleAmazonQ), intent: "receipt_page", q: singleAmazonQ } : null,
    },
    compset && {
      key: "compset",
      label: `${product.types ? `全${product.types}種` : "全種"}セットで探す`,
      note: "ダブりなく一度にそろえたいとき",
      rakuten: { href: rakutenSearchUrl(compset.q, "item_compset"), intent: "compset", q: compset.q },
      // 楽天用クエリは「コンプ」等の楽天語彙を含み Amazon ではほぼ0件になるので、商品名から組み直す
      amazon: compsetAmazonQ && amazonSearchUrl(compsetAmazonQ) ? { href: amazonSearchUrl(compsetAmazonQ), intent: "compset", q: compsetAmazonQ } : null,
    },
    preorder && {
      key: "preorder",
      label: "予約を探す",
      note: "発売前に確保したいとき",
      rakuten: { href: rakutenSearchUrl(preorder.q, "item_preorder"), intent: "preorder", q: preorder.q },
      amazon: null,
    },
  ].filter(Boolean);

  // スマホの固定バー（後述）は、通販欄が画面に入っている間は隠す（同じボタンを二重に出さない）
  const sectionRef = useRef(null);
  const [sectionVisible, setSectionVisible] = useState(false);
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setSectionVisible(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const single = rows[0];

  // バンダイ予約売り場で受付中の商品は、公式の予約（確実に届く・アフィリエイトではない）を先頭に出す
  const officialPreorder = isPreorderOpen(product);

  // 全種そろえたときの目安（1回の価格 × 種類数）。ガチャは何回で揃うか分からないので「約」
  const fullCost = product.price && product.types > 1 ? product.price * product.types : null;

  return (
    <>
    <section id="buy" ref={sectionRef} className="px-4 mt-4 mb-2 max-w-2xl mx-auto w-full">
      <div className="rounded-xl border border-cream-border bg-white px-4 pt-3.5 pb-3">
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-base font-bold text-brand-text">通販で探す</h2>
          <span
            className="text-[9px] leading-none px-1.5 py-0.5 rounded border border-cream-border text-brand-sub"
            aria-label="広告・プロモーション"
            title="アフィリエイト広告"
          >
            PR
          </span>
        </div>
        {fullCost && (
          <p className="m-0 mt-1 text-xs text-brand-sub">
            全{product.types}種そろえると <span className="font-bold text-brand-text">約{fullCost.toLocaleString()}円</span>（1回{product.price}円）
          </p>
        )}

        <div className="mt-2">
          {officialPreorder && (
            <div className="py-2.5" style={{ borderTop: "1px solid #EEE7DD" }}>
              <div className="flex flex-wrap items-baseline gap-x-2 mb-1.5">
                <span className="text-[13px] font-bold text-brand-text">公式で予約する</span>
                <span className="text-[11px] font-bold" style={{ color: "#B45309" }}>{preorderDeadlineLabel(product)}まで受付</span>
              </div>
              <a
                href={product.preorderUrl}
                target="_blank"
                rel="noopener"
                onClick={() => track("official", "official_preorder", product.name)}
                className="block py-2.5 rounded-lg text-[13px] font-bold text-center no-underline"
                style={{ border: "1.5px solid #2B6CB0", color: "#2B6CB0", background: "#FFFFFF" }}
              >
                ガシャポン予約（バンダイ公式通販）で見る
              </a>
            </div>
          )}
          {rows.map((r) => (
            <div key={r.key} className="py-2.5" style={{ borderTop: "1px solid #EEE7DD" }}>
              <div className="flex flex-wrap items-baseline gap-x-2 mb-1.5">
                <span className="text-[13px] font-bold text-brand-text">{r.label}</span>
                <span className="text-[11px] text-brand-sub">{r.note}</span>
              </div>
              <div className="flex gap-2">
                <a
                  href={r.rakuten.href}
                  target="_blank"
                  rel="nofollow sponsored noopener"
                  onClick={() => track("rakuten", r.rakuten.intent, r.rakuten.q)}
                  className="flex-1 block py-2.5 rounded-lg text-[13px] font-bold text-white text-center no-underline"
                  style={{ background: "#D60000" }}
                >
                  楽天市場
                </a>
                {r.amazon && (
                  <a
                    href={r.amazon.href}
                    target="_blank"
                    rel="nofollow sponsored noopener"
                    onClick={() => track("amazon", r.amazon.intent, r.amazon.q)}
                    className="flex-1 block py-2.5 rounded-lg text-[13px] font-bold text-center no-underline"
                    style={{ background: "#FFA41C", color: "#2E1A00" }}
                  >
                    Amazon
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>

        <p className="m-0 mt-1 text-[10px] text-brand-sub leading-relaxed">
          ※楽天アフィリエイト・Amazonアソシエイトを利用しています。価格・在庫・発売状況は各ストアのページでご確認ください。
        </p>
      </div>
    </section>

    {/* スマホだけの固定バー（2026-12-17）。
        商品ページを記事型にしたら、スマホの最初の画面に購入ボタンが入らなくなった
        （通販欄は1画面以上下）。検索から直接来て「どこで買える？」を知りたい人のために、
        価格と楽天・Amazonを画面下に1行で常に出す。PCは最初の画面で右列に情報が収まり、
        通販欄もすぐ下に見えるので出さない。
        計測は link_intent: "sticky"（通販欄の「1個だけ」と分けて効果を見る）。楽天の計測IDは receipt_page を流用 */}
    <div
      className="md:hidden fixed left-0 right-0 bottom-0 z-[90] transition-transform duration-200"
      style={{
        transform: sectionVisible ? "translateY(110%)" : "translateY(0)",
        background: "rgba(255,255,255,0.97)",
        borderTop: "1px solid #EEE7DD",
        boxShadow: "0 -4px 16px rgba(74,55,40,0.08)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
      aria-hidden={sectionVisible}
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="shrink-0 leading-tight">
          <div className="text-sm font-bold text-brand-text">{product.price ? `¥${product.price}` : ""}</div>
          {product.types ? <div className="text-[10px] text-brand-sub">全{product.types}種</div> : null}
        </div>
        <a
          href={single.rakuten.href}
          target="_blank"
          rel="nofollow sponsored noopener"
          tabIndex={sectionVisible ? -1 : 0}
          onClick={() => track("rakuten", "sticky", single.rakuten.q)}
          className="flex-[3] block py-2.5 rounded-lg text-[13px] font-bold text-white text-center no-underline"
          style={{ background: "#D60000" }}
        >
          楽天で探す
        </a>
        {single.amazon && (
          <a
            href={single.amazon.href}
            target="_blank"
            rel="nofollow sponsored noopener"
            tabIndex={sectionVisible ? -1 : 0}
            onClick={() => track("amazon", "sticky", single.amazon.q)}
            className="flex-[2] block py-2.5 rounded-lg text-[13px] font-bold text-center no-underline"
            style={{ background: "#FFA41C", color: "#2E1A00" }}
          >
            Amazon
          </a>
        )}
      </div>
    </div>
    </>
  );
}
