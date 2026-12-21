import Link from "next/link";
import { notFound } from "next/navigation";
import ReceiptPaper from "../../../components/ReceiptPaper";
import RakutenLinks from "../../../components/RakutenLinks";
import ProductName from "../../../components/ProductName";
import ProductThumb from "../../../components/ProductThumb";
import Breadcrumb from "../../../components/Breadcrumb";
import NewArrivalsSection from "../../../components/NewArrivalsSection";
import AdUnit from "../../../components/AdUnit";
import products from "../../../data/products.json";
import rakutenLinks from "../../../data/rakuten-links.json";
import { charactersForProduct } from "../../../data/characters";
import { seriesForProduct } from "../../../data/series";
import { isReleased, getReleaseYearMonth, formatYearMonth, releaseLabel } from "../../../lib/release";
import { isLowValueProduct } from "../../../lib/quality";

// ビルド時には1件も作らず、初回アクセス時に生成してキャッシュする（ISR）。
// 全件を事前生成すると .next/server/app/item だけで約108MB（1件約125KB×876件）になり、
// 1日5回前後のデプロイで Deployment Storage の無料枠10GBを使い切った（2026-10-29）。
// 空配列でも generateStaticParams を置くことで、毎リクエストのSSRではなく静的扱いになる。
export function generateStaticParams() {
  return [];
}

// 削除済み商品など未知のIDは、ページ本体の notFound() で本物の404を返す
// （200の「みつかりません」画面にするとソフト404になる）。
// 以前は dynamicParams = false で弾いていたが、事前生成しないので true が必須。
export const dynamicParams = true;

// 上限内に収まる最後の句点までを返す。
//
// 単純な slice だと語の途中で切れ、直後に連結される価格とくっついて
// 「…ミニチュアフィギュアチ¥400・全9種」のようにSERPで意味が通らなくなる。
// description の平均が29文字だった頃は80文字に届かず発動しなかったが、
// 2026-08-07に平均129文字へ伸ばしたことで全商品で顕在化した。
function clampToSentence(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastPeriod = cut.lastIndexOf("。");
  // 1文目すら収まらない場合だけ文字数で切り、切れていることを示す
  return lastPeriod > 0 ? cut.slice(0, lastPeriod + 1) : `${cut}… `;
}

export function generateMetadata({ params }) {
  const product = products.find((p) => p.id === params.id);
  if (!product) return { title: "商品が見つかりません | ガチャなう" };
  const typesText = product.types ? `・全${product.types}種` : "";
  // 薄い長尾ページは検索インデックスから外す（サイト全体の品質を底上げ）
  const lowValue = isLowValueProduct(product);
  // 発売済みは過去の週表記だと「古い情報」に見えCTRが落ちるため「発売中」に切り替える
  const released = isReleased(product);
  // 来年の発売は年を付ける（12月に「3月 下旬発売」だと今年の3月にも読める）
  const releaseTag = released ? "発売中" : `${releaseLabel(product)}発売`;
  // 汎用テンプレより実際の商品紹介文の方がSERPで訴求できるため優先して使う
  const descLead = product.description
    ? clampToSentence(product.description, 80)
    : `${product.name}（${product.brand}）のカプセルトイ。`;
  // 画像を取り込んでいない商品（エスケイジャパン等）は、楽天の商品画像があればそれを使う
  const ogImage = product.img || product.rakutenThumb;
  const ogImages = ogImage ? [ogImage] : undefined;
  return {
    title: `${product.name}｜¥${product.price}${typesText}【${releaseTag}】| ガチャなう`,
    description: `${descLead}¥${product.price}${typesText}／${releaseTag}。ラインナップ・価格・取扱店舗をチェック。`,
    robots: lowValue ? { index: false, follow: true } : { index: true, follow: true },
    alternates: { canonical: `https://gacha-now.net/item/${product.id}` },
    openGraph: {
      title: `${product.name}｜¥${product.price}${typesText}【${releaseTag}】`,
      description: `${product.brand}のカプセルトイ「${product.name}」¥${product.price}${typesText} ── ${releaseTag}`,
      images: ogImages,
    },
    // twitter を指定しないと、ルートlayoutの汎用（サイト名・サイト説明）が
    // そのまま継承され、X上で商品名が出ない。共有ボタンから飛ぶ先なので上書きする。
    //
    // card は summary（正方形サムネ）にしている。商品画像は正方形で、
    // ラインナップ全種を縦に並べた構図が多く、summary_large_image の
    // 1.91:1 センタークロップだと上下の種類が切り落とされるため。
    twitter: {
      card: "summary",
      title: `${product.name}｜¥${product.price}${typesText}【${releaseTag}】`,
      description: `${product.brand}のカプセルトイ「${product.name}」¥${product.price}${typesText} ── ${releaseTag}`,
      images: ogImages,
    },
  };
}

export default function ItemPage({ params }) {
  const product = products.find((p) => p.id === params.id);

  if (!product) notFound();

  // 画像の無い商品では Product 自体を出さない。offers 付きの Product は
  // Google の「販売者のリスティング」扱いで image が必須項目のため、欠けると
  // Search Console で重大な問題として報告される（2026-11-09）。
  const productImages = product.images && product.images.length > 0 ? product.images : (product.img ? [product.img] : null);
  const productLd = productImages && {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    image: productImages,
    description: product.description || `${product.name}${product.types ? `（全${product.types}種）` : ""}のカプセルトイ新作情報。${product.releaseWeek}発売。`,
    brand: { "@type": "Brand", name: product.brand },
    offers: {
      "@type": "Offer",
      price: product.price,
      priceCurrency: "JPY",
      availability: isReleased(product)
        ? "https://schema.org/InStock"
        : "https://schema.org/PreOrder",
      url: `https://gacha-now.net/item/${product.id}`,
    },
  };

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "ホーム", item: "https://gacha-now.net" },
      { "@type": "ListItem", position: 2, name: product.brand, item: `https://gacha-now.net/brand/${product.brandSlug}` },
      { "@type": "ListItem", position: 3, name: product.name, item: `https://gacha-now.net/item/${product.id}` },
    ],
  };

  const characters = charactersForProduct(product);
  const series = seriesForProduct(product);
  const characterIds = new Set();
  const related = products.filter((p) => p.id !== product.id && p.brand === product.brand);
  related.forEach((p) => characterIds.add(p.id));
  characters.forEach((c) => {
    const re = new RegExp(c.pattern);
    products.forEach((p) => {
      if (p.id !== product.id && !characterIds.has(p.id) && re.test(p.name)) {
        characterIds.add(p.id);
        related.push(p);
      }
    });
  });
  const relatedItems = related.slice(0, 6);
  // 関連ガチャの見出しに出す作品名。ブランドが分類不能なら最初のキャラ名、それも無ければ出さない
  const GENERIC_BRANDS = ["その他", "New", "キャラクター"];
  const ipName = !GENERIC_BRANDS.includes(product.brand) ? product.brand : (characters[0] && characters[0].name) || null;
  // 関連は同じ作品の商品が並ぶので、名前の頭の作品名を省いて違う部分を見せる（2026-12-17）。
  // 例: 「ハイキュー!! みあげてすたぁマスコット…」が4つ並び、学校名などの違いが切れて見えなかった。
  const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const shortName = (name) => {
    if (!ipName) return name;
    // ブランド名「ハイキュー」に対し商品名は「ハイキュー!!」のように記号が続くことがあるので、続く記号もまとめて省く
    const rest = name.replace(new RegExp(`^\\s*${escapeRe(ipName)}[!！?？・:：\\s　]*`), "");
    return rest.length >= 4 ? rest : name;
  };
  // 薄い商品ページには広告を出さない。generateMetadata で noindex にしている
  // のと同じ判定で、[[adsense-recovery]] の「有用性の低いコンテンツ」を
  // 広告付きで晒し続けないため（noindexでも人と審査担当者は到達できる）
  const showAds = !isLowValueProduct(product);
  const releaseMonth = getReleaseYearMonth(product);

  return (
    <>
      {productLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productLd) }} />
      )}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }} />
      <div className="px-4 pt-4">
        <Breadcrumb
          items={[
            { name: "ホーム", href: "/" },
            { name: product.brand, href: `/brand/${product.brandSlug}` },
            { name: product.name },
          ]}
        />
      </div>
      <ReceiptPaper product={product} isPage={true} />

      <RakutenLinks product={product} links={rakutenLinks[product.id]} />

      {/* 商品情報を読み切った直後に置く。商品画像やレシートより上だと本題が押し下がる */}
      {showAds && (
        <div className="px-4 max-w-2xl mx-auto w-full">
          <AdUnit name="inContent" />
        </div>
      )}

      {relatedItems.length > 0 && (
        <section className="px-4 mt-8 max-w-2xl mx-auto w-full">
          <h2 className="text-lg font-bold text-brand-text mb-3 border-l-4 border-brand-accent pl-3">
            {ipName ? `${ipName}のほかのガチャ` : "関連するガチャ"}
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {relatedItems.map((p) => (
              <Link
                key={p.id}
                href={`/item/${p.id}`}
                className="block bg-white rounded-xl overflow-hidden no-underline transition-transform active:scale-[0.98]"
                style={{ border: "1px solid #E9E2D8", borderTop: `4px solid ${p.color || "#E8756D"}`, boxShadow: "0 2px 8px rgba(74,55,40,0.07)" }}
              >
                {(p.img || p.rakutenThumb) && (
                  <ProductThumb
                    product={p}
                    className="w-full aspect-square object-cover bg-cream-dark"
                  />
                )}
                <div className="px-2.5 pt-2 pb-2.5">
                  <div className="text-[13px] font-bold text-brand-text leading-snug line-clamp-2" style={{ minHeight: "2.75em" }}>
                    {shortName(p.name)}
                  </div>
                  <div className="text-[11px] text-brand-sub mt-1">
                    {p.releaseWeek ? releaseLabel(p) : "発売日未定"} ・ ¥{p.price}{p.types ? ` / 全${p.types}種` : ""}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 一覧へのリンク。以前は新着ガチャのさらに下（最下部）にあり見られていなかったので、関連ガチャの直下へ */}
      <section className="px-4 mt-4 max-w-2xl mx-auto w-full">
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/brand/${product.brandSlug}`}
            className="px-3 py-1.5 bg-white border border-cream-border rounded-full text-xs text-brand-text no-underline hover:border-brand-accent transition-colors"
          >
            {product.brand}の新作一覧 →
          </Link>
          {characters.map((c) => (
            <Link
              key={c.slug}
              href={`/character/${c.slug}`}
              className="px-3 py-1.5 bg-white border border-cream-border rounded-full text-xs text-brand-text no-underline hover:border-brand-accent transition-colors"
            >
              #{c.name}のガチャ一覧
            </Link>
          ))}
          {series.map((s) => (
            <Link
              key={s.slug}
              href={`/series/${s.slug}`}
              className="px-3 py-1.5 bg-white border border-cream-border rounded-full text-xs text-brand-text no-underline hover:border-brand-accent transition-colors"
            >
              {s.name}シリーズ一覧
            </Link>
          ))}
          {releaseMonth && (
            <Link
              href={`/release/${releaseMonth}`}
              className="px-3 py-1.5 bg-white border border-cream-border rounded-full text-xs text-brand-text no-underline hover:border-brand-accent transition-colors"
            >
              {formatYearMonth(releaseMonth)}発売の一覧
            </Link>
          )}
        </div>
      </section>

      <div className="px-4 max-w-2xl mx-auto w-full">
        <NewArrivalsSection
          excludeIds={[product.id, ...relatedItems.map((p) => p.id)]}
          limit={4}
          className="mt-8 mb-10"
          gridClass="grid-cols-2 md:grid-cols-4"
        />
      </div>


      {showAds && (
        <div className="px-4 mb-10 max-w-2xl mx-auto w-full">
          <AdUnit name="pageBottom" />
        </div>
      )}
      {/* スマホの購入固定バー（RakutenLinks）にページ末尾が隠れないための余白。
          バーは iPhone の下端の余白（safe-area）のぶん高くなるので、それも足す（2026-12-18） */}
      <div className="md:hidden" style={{ height: "calc(4.5rem + env(safe-area-inset-bottom))" }} aria-hidden="true" />
    </>
  );
}
