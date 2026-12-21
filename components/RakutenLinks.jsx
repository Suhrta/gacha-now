"use client";
import { useEffect, useRef, useState } from "react";
import { rakutenSearchUrl, amazonSearchUrl, amazonQuery } from "../lib/affiliate";
import { isRakutenPointDay } from "../lib/rakuten-day";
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
 * 2026-12-19: 「1個だけ」と「全種セット」を1行にまとめた（楽天・Amazonを1つずつ）。
 * 残したのは商品名だけの検索。単品もセットも結果に出るうえ、8月の楽天成果7件は全部こちらで、
 * セット検索は46クリックで0件だった。セットの検証結果（links.compset）は案内文の出し分けにだけ使う。
 *
 * links は data/rakuten-links.json の当該商品エントリ（無い商品もある）:
 *   { compset?: {q,count}, preorder?: {q,count} }
 * compset・preorder のクエリはビルド時に楽天APIで実在を確認済み（0件・無関係のリンクを出さない）。
 *
 * 計測: GA4 affiliate_click。link_intent と楽天の計測IDは以前と同じ値を使う
 * （商品名で検索 = receipt_page、予約 = preorder/item_preorder）。
 * 変更前後のクリック率をそのまま比べられるようにするため。
 *
 * shop は食玩の商品ページ用（lib/shokugan.js の shokuganShop）。検索語・案内文・計測名だけを差し替え、
 * 見た目はガチャと共通にする。{ note, intent, stickyIntent, rakuten: {href,q}, amazon: {href,q} | null }
 */
export default function RakutenLinks({ product, links, shop }) {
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

  const rows = [
    shop ? {
      key: "main",
      label: null,
      note: shop.note,
      rakuten: { ...shop.rakuten, intent: shop.intent },
      amazon: shop.amazon && { ...shop.amazon, intent: shop.intent },
    } : {
      key: "main",
      // 見出しは欄の「通販で探す」で足りる。セットがあると言うのは楽天で実在を確認できた商品だけ
      label: null,
      note: compset ? `単品も${product.types ? `全${product.types}種` : "全種"}セットもまとめて探せます` : null,
      rakuten: { href: rakutenSearchUrl(product.name, "receipt_page"), intent: "receipt_page", q: product.name },
      amazon: singleAmazonQ && amazonSearchUrl(singleAmazonQ) ? { href: amazonSearchUrl(singleAmazonQ), intent: "receipt_page", q: singleAmazonQ } : null,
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
  const stickyIntent = (shop && shop.stickyIntent) || "sticky";

  // 楽天「5と0のつく日」の案内。ページは作り置きなので、開いた端末の時刻で判定する
  const [pointDay, setPointDay] = useState(false);
  useEffect(() => setPointDay(isRakutenPointDay()), []);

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

        {pointDay && (
          <p className="m-0 mt-2 px-2.5 py-1.5 rounded-lg text-[11px] leading-relaxed" style={{ background: "#FFF1F0", color: "#A30000" }}>
            <span className="font-bold">今日は楽天「5と0のつく日」でポイントアップ</span>
            <span className="block text-[10px]">楽天カード払いと、楽天での当日エントリーが必要です</span>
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
              {(r.label || r.note) && (
                <div className="flex flex-wrap items-baseline gap-x-2 mb-1.5">
                  {r.label && <span className="text-[13px] font-bold text-brand-text">{r.label}</span>}
                  {r.note && <span className="text-[11px] text-brand-sub">{r.note}</span>}
                </div>
              )}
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
        計測は link_intent: "sticky"（通販欄の receipt_page と分けて効果を見る）。楽天の計測IDは receipt_page を流用 */}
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
          onClick={() => track("rakuten", stickyIntent, single.rakuten.q)}
          className="flex-[3] block py-2.5 rounded-lg text-[13px] font-bold text-white text-center no-underline"
          style={{ background: "#D60000" }}
        >
          楽天で探す
          {pointDay && <span className="block text-[10px] font-normal leading-none mt-0.5">今日は5と0のつく日</span>}
        </a>
        {single.amazon && (
          <a
            href={single.amazon.href}
            target="_blank"
            rel="nofollow sponsored noopener"
            tabIndex={sectionVisible ? -1 : 0}
            onClick={() => track("amazon", stickyIntent, single.amazon.q)}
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
