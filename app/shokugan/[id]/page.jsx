import Link from "next/link";
import { notFound } from "next/navigation";
import Footer from "../../../components/Footer";
import Breadcrumb from "../../../components/Breadcrumb";
import shokugan from "../../../data/shokugan.json";
import products from "../../../data/products.json";
import RakutenLinks from "../../../components/RakutenLinks";
import ProductName from "../../../components/ProductName";
import ReleaseBadge from "../../../components/ReleaseBadge";
import ExpandableText from "../../../components/ExpandableText";
import ShareButtons from "../../../components/ShareButtons";
import ShokuganImage from "../../../components/ShokuganImage";
import NoImage from "../../../components/NoImage";
import Icon from "../../../components/Icon";
import {
  isPublishable,
  isReleased,
  releaseLabel,
  shortPriceLabel,
  imageUrl,
  relatedGacha,
  byReleaseAsc,
  imageFirst,
  shokuganShop,
} from "../../../lib/shokugan";
import { DATA_UPDATED } from "../../../lib/site-meta";

const items = shokugan.filter(isPublishable);

export function generateStaticParams() {
  return items.map((i) => ({ id: i.id }));
}

// 掲載条件を満たさないIDは本物の404を返す（200の「みつかりません」はソフト404になる）。
export const dynamicParams = false;

function load(id) {
  return items.find((i) => i.id === id) || null;
}

export function generateMetadata({ params }) {
  const item = load(params.id);
  if (!item) return { title: "商品が見つかりません | ガチャなう" };

  const released = isReleased(item);
  const tag = released ? "発売中" : releaseLabel(item);
  const priceText = shortPriceLabel(item) || "";
  const lead = item.description ? item.description.slice(0, 80) : "";

  return {
    title: `${item.name}｜${priceText}【${tag}】食玩 | ガチャなう`,
    description: `${lead}${priceText ? `${priceText}／` : ""}${releaseLabel(item)}。通販の在庫・BOX（箱買い）もチェックできます。`,
    alternates: { canonical: `https://gacha-now.net/shokugan/${item.id}` },
    robots: { index: true, follow: true },
    openGraph: {
      title: `${item.name}｜${priceText}【${tag}】`,
      description: `バンダイの食玩「${item.name}」${priceText}。${releaseLabel(item)}。`,
      images: imageUrl(item) ? [imageUrl(item)] : [],
    },
  };
}

export default function ShokuganItemPage({ params }) {
  const item = load(params.id);
  if (!item) notFound();

  const released = isReleased(item);
  const related = relatedGacha(item, products);
  const alsoShokugan = items
    .filter((i) => i.id !== item.id && i.releaseYm === item.releaseYm)
    .sort(imageFirst(byReleaseAsc))
    .slice(0, 6);

  const shop = shokuganShop(item);
  const ship = item.releaseKind === "ship";
  const monthLabel = item.releaseYm ? `${item.releaseYm.replace("-", "年").replace("年0", "年")}月` : null;
  // 今年の発売は年を省く（ガチャの商品ページと同じ。3列に収めるため）
  const dateText = item.releaseYm
    ? releaseLabel(item).replace(/(発売|発送)$/, "").replace(new RegExp(`^${new Date().getFullYear()}年`), "")
    : "未定";
  const facts = [
    { l: ship ? "発送" : "発売", v: dateText, badge: ship ? null : released ? "発売中" : "発売前" },
    {
      l: "価格",
      v: shortPriceLabel(item) || "—",
      // 紹介文は税抜の数字で書かれているので、税抜も併記して食い違って見えないようにする
      sub: item.priceTaxIn && item.price && item.priceTaxIn !== item.price ? `税抜 ¥${item.price}` : null,
    },
    { l: "販売", v: ship ? "通販限定" : "店頭販売" },
  ];
  const shareProduct = {
    id: item.id,
    name: item.name,
    brand: "食玩",
    price: item.priceTaxIn ?? item.price,
    sharePath: `/shokugan/${item.id}`,
    ...(item.releaseYm && !ship ? { releaseWeek: releaseLabel(item).replace(/発売$/, "") } : {}),
  };

  // 構造化データ。価格は公式の表示価格（事実）をそのまま使う。
  // availability は発売日で出し分ける（ガチャ側で発売前を InStock と申告していた
  // 不具合があったため、ここは最初から正しく出す）。
  //
  // 画像の無い商品では Product 自体を出さない。offers 付きの Product は
  // Google の「販売者のリスティング」扱いで image が必須項目のため、欠けると
  // Search Console で重大な問題として報告される（2026-11-09。掲載89件中27件が画像なし）。
  const productLd = imageUrl(item) && {
    "@context": "https://schema.org",
    "@type": "Product",
    name: item.name,
    image: [imageUrl(item)],
    ...(item.description ? { description: item.description } : {}),
    brand: { "@type": "Brand", name: "バンダイ" },
    // 構造化データの price は総額（税込）を申告する。税抜を出すと
    // 検索結果に表示される金額が実際の支払額と食い違う。
    ...(typeof (item.priceTaxIn ?? item.price) === "number"
      ? {
          offers: {
            "@type": "Offer",
            price: item.priceTaxIn ?? item.price,
            priceCurrency: "JPY",
            availability: released
              ? "https://schema.org/InStock"
              : "https://schema.org/PreOrder",
            url: `https://gacha-now.net/shokugan/${item.id}`,
          },
        }
      : {}),
  };

  return (
    <>
      {productLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(productLd) }}
        />
      )}

      {/* 並び・見た目はガチャの商品ページ（app/item/[id] と ReceiptPaper の isPage 表示）に揃えてある。
          片方の見た目を変えるときは、もう片方も合わせること。 */}
      <div className="px-4 pt-4">
        <Breadcrumb
          items={[
            { name: "ホーム", href: "/" },
            { name: "食玩", href: "/shokugan" },
            ...(item.releaseYm
              ? [{ name: monthLabel, href: `/shokugan/release/${item.releaseYm}` }]
              : []),
            { name: item.name },
          ]}
        />
      </div>

      <div className="max-w-2xl mx-auto pt-3 pb-2 px-4 w-full">
        {/* 商品名はスマホ用とPC用の両方がHTMLに入るので、h1 はスマホ側の1つだけにする */}
        <h1 className="md:hidden m-0 mb-3 font-sans font-bold text-brand-text leading-snug text-lg">
          <ProductName name={item.name} />
        </h1>

        <div className="md:flex md:flex-row md:gap-5">
          <div className="md:w-[300px] lg:w-[360px] md:shrink-0">
            <div className="rounded-lg overflow-hidden mb-2">
              {/* 楽天の画像は正方形とは限らないので、切り抜かずに全体を見せる */}
              <ShokuganImage
                src={imageUrl(item)}
                alt={item.name}
                className="w-full block aspect-square object-contain bg-white"
                fallback={<NoImage />}
              />
            </div>
          </div>

          <div className="md:flex-1 mt-2 md:mt-0">
            <div className="hidden md:block mb-2 font-sans font-bold text-brand-text leading-snug text-xl">
              <ProductName name={item.name} />
            </div>

            <dl
              className="grid grid-cols-3 gap-x-3 m-0 mb-3 py-1"
              style={{ borderTop: "1px solid #EEE7DD", borderBottom: "1px solid #EEE7DD" }}
            >
              {facts.map((r) => (
                <div key={r.l} className="py-1.5">
                  <dt className="font-sans text-[10px] md:text-[11px]" style={{ color: "#A39382" }}>{r.l}</dt>
                  <dd className="m-0 font-sans text-sm font-bold text-brand-text leading-snug">
                    {r.v}
                    {r.badge && <ReleaseBadge label={r.badge} className="ml-1.5 align-[2px]" />}
                  </dd>
                  {r.sub && <dd className="m-0 font-sans text-[11px] text-brand-sub">{r.sub}</dd>}
                </div>
              ))}
            </dl>

            {item.description && (
              <div className="mb-3">
                <ExpandableText
                  lines={3}
                  className="font-sans text-xs md:text-sm"
                  style={{ color: "#6B5B4E", lineHeight: 1.75 }}
                >
                  {item.description}
                </ExpandableText>
              </div>
            )}

            {/* 通販欄を出せない商品（プレミアムバンダイ限定など）は、公式サイトが唯一の行き先なのでボタンにする */}
            {!shop && item.officialUrl && (
              <a
                href={item.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 mt-3 py-2.5 rounded-lg font-sans text-[13px] font-bold no-underline"
                style={{ border: "1.5px solid #2B6CB0", color: "#2B6CB0", background: "#FFFFFF" }}
              >
                <Icon name="external" />バンダイ公式サイトで見る
              </a>
            )}

            <div className="flex items-center justify-center flex-wrap gap-x-5 gap-y-1 mt-3">
              <ShareButtons product={shareProduct} placement="shokugan_page" variant="link" />
              {shop && item.officialUrl && (
                <a
                  href={item.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="no-underline font-sans text-xs"
                  style={{ color: "#9B8978" }}
                >
                  <Icon name="external" className="mr-1" />公式サイト
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {shop && (
        <RakutenLinks
          product={{ id: item.id, name: item.name, brand: "食玩", price: item.priceTaxIn ?? item.price }}
          shop={shop}
        />
      )}

      {alsoShokugan.length > 0 && (
        <section className="px-4 mt-8 max-w-2xl mx-auto w-full">
          <h2 className="text-lg font-bold text-brand-text mb-3 border-l-4 border-brand-accent pl-3">
            同じ時期に出る食玩
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {alsoShokugan.map((i) => (
              <Link
                key={i.id}
                href={`/shokugan/${i.id}`}
                className="block bg-white rounded-xl overflow-hidden no-underline transition-transform active:scale-[0.98]"
                style={{ border: "1px solid #E9E2D8", borderTop: "4px solid #E8756D", boxShadow: "0 2px 8px rgba(74,55,40,0.07)" }}
              >
                <ShokuganImage
                  src={imageUrl(i)}
                  alt={i.name}
                  lazy
                  className="w-full aspect-square object-contain bg-white"
                  fallback={
                    <div className="w-full aspect-square bg-cream-dark flex items-center justify-center" aria-hidden="true">
                      <span className="font-sans text-[10px] text-brand-sub">画像なし</span>
                    </div>
                  }
                />
                <div className="px-2.5 pt-2 pb-2.5">
                  <div className="text-[13px] font-bold text-brand-text leading-snug line-clamp-2" style={{ minHeight: "2.75em" }}>
                    {i.name}
                  </div>
                  <div className="text-[11px] text-brand-sub mt-1">
                    {[releaseLabel(i).replace(/^\d+年/, ""), shortPriceLabel(i)].filter(Boolean).join(" ・ ")}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="px-4 mt-4 mb-10 max-w-2xl mx-auto w-full">
        <div className="flex flex-wrap gap-2">
          {[
            { href: "/shokugan", label: "食玩の新作一覧 →" },
            ...(item.releaseYm
              ? [{ href: `/shokugan/release/${item.releaseYm}`, label: `${monthLabel}発売の食玩` }]
              : []),
            ...related.map((r) => ({ href: `/brand/${r.brandSlug}`, label: `${r.brand}のガチャ一覧` })),
          ].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="px-3 py-1.5 bg-white border border-cream-border rounded-full text-xs text-brand-text no-underline hover:border-brand-accent transition-colors"
            >
              {l.label}
            </Link>
          ))}
        </div>
      </section>

      <Footer />
      {/* スマホの購入固定バー（RakutenLinks）にページ末尾が隠れないための余白 */}
      {shop && (
        <div className="md:hidden" style={{ height: "calc(4.5rem + env(safe-area-inset-bottom))" }} aria-hidden="true" />
      )}
    </>
  );
}
