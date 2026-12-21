/**
 * shokugan-name.js - 食玩を商品名で楽天検索するときの共通処理
 *
 * JANで引けない商品（JANで出品していない店舗しか無い、JAN自体が公式に載っていない）のために使う。
 * 使う側: pick-shokugan-images.js（画像）、enrich-shokugan.js（新品の出品があるか）
 */

// 商品名の区切りとして無視する文字。店舗ごとに「～」「〜」や空白の入れ方が違う。
const SEP = "[\\s&＆『』「」【】（）()\\[\\]～〜~♪☆・/／-]";

// SMP シリーズの正式名称。店舗によって入れたり入れなかったりする。
const SMP_LONG = /\[SHOKUGAN MODELING PROJECT\]/i;

/** 店舗の商品名には入らない注記を落とす。 */
function plainName(name) {
  return String(name || "")
    .replace(/&amp;/g, "&")
    .replace(/【[^】]*】/g, " ") // 【プレミアムバンダイ限定】など
    .replace(SMP_LONG, " ")
    .normalize("NFKC")
    .replace(/\((再販|[^()]*リニューアル|\d+号サイズ)\)/g, " ")
    .trim()
    .replace(/^\d+\s+/, ""); // 「【定番単品販売】27 ポケモン…」の通し番号
}

/** 楽天に投げる検索語。1文字だけの語があると 400 (keyword is not valid) になるので除く。 */
export function nameKeyword(name) {
  return plainName(name)
    .split(new RegExp(`${SEP}+`))
    .filter((w) => [...w].length > 1)
    .join(" ");
}

/**
 * 店舗の商品名が、この商品そのものを指しているか。
 * 名前で引くと続編や色違いが混ざる（「カスタムキーリング」で「カスタムキーリング2」、
 * 「ガオハンター」で「ガオハンターブルームーン」）ので、商品名が丸ごと入っていて、
 * 直後に数字・英字・カタカナ・漢字が続かないものだけを通す。
 */
export function isSameProduct(itemName, shopName) {
  const chars = [...plainName(itemName).replace(new RegExp(SEP, "g"), "")];
  if (chars.length === 0) return false;
  const pattern = chars.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(`${SEP}*`);
  return new RegExp(`${pattern}(?![0-9A-Za-zァ-ヶー一-龠])`, "i").test(
    String(shopName || "").normalize("NFKC").replace(SMP_LONG, " ")
  );
}

/** 中古品の出品か。中古は現物写真で、価格も定価と大きく違うので使わない。 */
export function isUsed(shopName) {
  return /中古/.test(String(shopName || ""));
}
