/**
 * collect.js v5 - ガチャガチャ新作情報を公式サイトから正確に収集
 *
 * 【v4からの変更点】
 * - キタンクラブ追加: Puppeteerで新商品ページから商品URL取得 → cheerioで詳細パース
 * - ブランド自動判定強化: BRAND_MAP + サイトカテゴリタグ + 商品名推定の3段階フォールバック
 * - 新IPが出ても自動でカテゴリ分けされる
 *
 * 対応メーカー:
 *   1. バンダイ（ガシャポン公式 scheduleページ）
 *   2. タカラトミーアーツ（カレンダー + 詳細ページ）
 *   3. キタンクラブ（新商品ページ → 詳細ページ）
 */

import fs from "fs";
import https from "https";
import tls from "tls";
import path from "path";
import { fileURLToPath } from "url";
import puppeteer from "puppeteer";
import * as cheerio from "cheerio";
import { detectBrand, GENERIC_BRANDS } from "./brand.js";
import { isMarkerCharm } from "../data/series.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 「全○種」を抽出（全角数字にも対応）。取れなければ null
function extractTypes(html) {
  const m = html.match(/全\s*([0-9０-９]+)\s*種/);
  if (!m) return null;
  const half = m[1].replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0));
  const n = parseInt(half, 10);
  return Number.isFinite(n) && n > 0 && n <= 99 ? n : null;
}

// バンダイ詳細ページから種類数を取得（失敗時は null）
async function fetchBandaiTypes(janCode) {
  try {
    const res = await fetch(`https://gashapon.jp/products/detail.php?jan_code=${janCode}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return null;
    return extractTypes(await res.text());
  } catch {
    return null;
  }
}

// ブランド判定は scripts/brand.js に集約（collect/structure/rebrand で同じ定義を使う）

// ========================================
// 1. バンダイ ガシャポン公式（scheduleページから全情報取得）
// ========================================
async function collectFromBandai() {
  const articles = [];
  try {
    console.log("  📡 バンダイ ガシャポン公式");

    const now = new Date();
    const months = [];
    for (let offset = -1; offset <= 1; offset++) {
      const d = new Date(now);
      d.setMonth(d.getMonth() + offset);
      const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
      months.push(ym);
    }

    for (const ym of months) {
      const url = `https://gashapon.jp/schedule/?ym=${ym}`;
      console.log(`    → ${ym}`);
      const res = await fetch(url, {
  headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
  }
});
      const html = await res.text();

      // 発売週セクション検出
      // HTML: <span class="pg-schedule__month--date">3</span>
      //       <span class="pg-schedule__month--text">月第</span>
      //       <span class="pg-schedule__month--date">1</span>
      //       <span class="pg-schedule__month--text">週より順次</span>
      const weekPositions = [];
      const year = ym.slice(0, 4);
      const weekRegex = /pg-schedule__month--date">\s*(\d+)\s*<\/span>\s*<span[^>]*>\s*月第\s*<\/span>\s*<span[^>]*>\s*(\d+)\s*<\/span>\s*<span[^>]*>\s*週/g;
      let weekMatch;
      while ((weekMatch = weekRegex.exec(html)) !== null) {
        weekPositions.push({
          pos: weekMatch.index,
          week: `${year}年${weekMatch[1]}月 第${weekMatch[2]}週`,
        });
      }

      // 商品ブロック取得
      const blockRegex = /<a[^>]*href="[^"]*detail\.php\?jan_code=(\d+)"[^>]*>([\s\S]*?)<\/a>/g;
      let match;

      while ((match = blockRegex.exec(html)) !== null) {
        const janCode = match[1];
        const block = match[2];
        const blockPos = match.index;

        // 発売週判定
        let releaseWeek = "未定";
        for (const wp of weekPositions) {
          if (wp.pos < blockPos) releaseWeek = wp.week;
        }

        // 画像URL
        const imgMatch = block.match(/src="(https:\/\/bandai-a\.akamaihd\.net[^"]+)"/);
        const imageUrl = imgMatch ? imgMatch[1] : null;

        // ラインナップ画像配列（バンダイは _1.jpg 〜 _N.jpg で個別画像がある）
        const images = [];
        if (imageUrl) {
          images.push(imageUrl);
          // 画像IDを抽出して連番画像URLを生成（_2〜_types+1まで）
          const idMatch = imageUrl.match(/\/(\d+)_\d+\.\w+$/);
          if (idMatch) {
            const imgId = idMatch[1];
            const baseUrl = imageUrl.replace(/\/[a-z]+\/(\d+_\d+\.\w+)$/, "");
            const ext = imageUrl.match(/\.(\w+)$/)?.[1] || "jpg";
            const size = imageUrl.match(/\/model\/([^/]+)\//)?.[1] || "b";
            // types不明の場合はとりあえず最大12枚分URLを生成（存在しない画像は表示時にスキップ）
            for (let n = 2; n <= 12; n++) {
              images.push(`https://bandai-a.akamaihd.net/bc/img/model/${size}/${imgId}_${n}.${ext}`);
            }
          }
        }

        // 価格: <span class="c-card__price--main">500</span>
        const priceMatch = block.match(/c-card__price--main">\s*(\d+)\s*</);
        const price = priceMatch ? parseInt(priceMatch[1]) : null;

        // 商品名: <p class="c-card__name">商品名</p>
        const cardNameMatch = block.match(/c-card__name">\s*([^<]+)\s*</);
        let name = cardNameMatch ? cardNameMatch[1].trim() : "";

        // フラットガシャポン：altから取得
        if (!name || name.length < 3) {
          const altMatch = match[0].match(/alt="([^"]+)"/);
          if (altMatch) name = altMatch[1].trim();
        }

        const brand = detectBrand(name);

        if (name && name.length > 2 && !name.startsWith("*")) {
          // 詳細ページから種類数を取得（一覧ページには載っていないため）
          const types = await fetchBandaiTypes(janCode);
          await new Promise((r) => setTimeout(r, 500)); // レート制限

          articles.push({
            title: name,
            url: `https://gashapon.jp/products/detail.php?jan_code=${janCode}`,
            source: "バンダイ公式",
            imageUrl,
            images,
            price,
            releaseWeek,
            brand,
            types,
          });
        }
      }

      await new Promise((r) => setTimeout(r, 1500));
    }
  } catch (err) {
    console.error(`  ❌ バンダイ公式 失敗: ${err.message}`);
  }
  return articles;
}

// ========================================
// 2. タカラトミーアーツ公式（カレンダー + 詳細ページ）
// ========================================
async function collectFromTakaraTomy() {
  const articles = [];
  try {
    console.log("  📡 タカラトミーアーツ公式");
    const res = await fetch("https://www.takaratomy-arts.co.jp/items/gacha/calendar/");
    const html = await res.text();

    // 発売週セクション検出
    const weekSections = [];
    const currentYear = new Date().getFullYear();

    // パターン1: *3*月*9*日週発売（旧）/ <em>3</em>月<em>9</em>日週発売（新）
    const dateWeekRegex = /(?:\*|<em>)(\d+)(?:\*|<\/em>)月(?:\*|<em>)(\d+)(?:\*|<\/em>)日週発売/g;
    let secMatch;
    while ((secMatch = dateWeekRegex.exec(html)) !== null) {
      weekSections.push({
        pos: secMatch.index,
        week: `${currentYear}年${secMatch[1]}月 ${secMatch[2]}日週`,
      });
    }

    // パターン2: *3*月発売週未定（旧）/ <em>3</em>月発売週未定（新）
    const undefinedRegex = /(?:\*|<em>)(\d+)(?:\*|<\/em>)月発売週未定/g;
    while ((secMatch = undefinedRegex.exec(html)) !== null) {
      weekSections.push({
        pos: secMatch.index,
        week: `${currentYear}年${secMatch[1]}月 未定`,
      });
    }

    // 商品ブロック取得
    const blockRegex = /<a[^>]*item\.html\?n=(\w+)[^>]*>([\s\S]*?)<\/a>/g;
    let match;
    const productList = [];

    while ((match = blockRegex.exec(html)) !== null) {
      const productId = match[1];
      const block = match[2];
      const blockPos = match.index;

      const imgMatch = block.match(/src="(https:\/\/www\.takaratomy-arts\.co\.jp\/upfiles\/products\/[^"]+)"/);
      const imageUrl = imgMatch ? imgMatch[1] : null;

      const nameMatch = block.match(/<p[^>]*>([^<]+)<\/p>/);
      const name = nameMatch ? nameMatch[1].trim() : "";

      let releaseWeek = "未定";
      for (const ws of weekSections) {
        if (ws.pos < blockPos) releaseWeek = ws.week;
      }

      if (name && name.length > 2) {
        productList.push({ productId, name, imageUrl, releaseWeek });
      }
    }

    // 詳細ページから価格・種類数取得
    console.log(`    → ${productList.length}件の詳細ページを取得中...`);
    for (const item of productList) {
      let price = null;
      let types = null;

      try {
        const detailUrl = `https://www.takaratomy-arts.co.jp/items/item.html?n=${item.productId}`;
        const dRes = await fetch(detailUrl);
        const dHtml = await dRes.text();

        const priceMatch = dHtml.match(/■価格[:：]\s*(\d{3,4})円/);
        price = priceMatch ? parseInt(priceMatch[1]) : null;

        const typesMatch = dHtml.match(/全(\d+)種/);
        types = typesMatch ? parseInt(typesMatch[1]) : null;

        // 詳細ページの発売時期で上書き
        // パターン1: 「2026年3月9日週」
        const relMatch = dHtml.match(/(\d{4})年(\d+)月(\d+)日週/);
        if (relMatch) {
          item.releaseWeek = `${relMatch[1]}年${relMatch[2]}月 ${relMatch[3]}日週`;
        } else {
          // パターン2: 「3月9日週」（年なし）
          const relMatch2 = dHtml.match(/(\d+)月(\d+)日週/);
          if (relMatch2) {
            item.releaseWeek = `${currentYear}年${relMatch2[1]}月 ${relMatch2[2]}日週`;
          } else {
            // パターン3: 「2026年3月中旬」「2026年3月」等
            const relMatch3 = dHtml.match(/発売時期[:：]\s*(\d{4})年(\d+)月\s*(上旬|中旬|下旬)?/);
            if (relMatch3) {
              const suffix = relMatch3[3] || "";
              item.releaseWeek = `${relMatch3[1]}年${relMatch3[2]}月${suffix ? " " + suffix : ""}`;
            }
          }
        }
      } catch (err) {
        console.error(`    ⚠️ ${item.name}: ${err.message}`);
      }

      articles.push({
        title: item.name,
        url: `https://www.takaratomy-arts.co.jp/items/item.html?n=${item.productId}`,
        source: "タカラトミーアーツ公式",
        imageUrl: item.imageUrl,
        images: item.imageUrl ? [item.imageUrl] : [],
        price,
        releaseWeek: item.releaseWeek,
        brand: detectBrand(item.name),
        types,
      });

      // レート制限
      await new Promise((r) => setTimeout(r, 1000));
    }
  } catch (err) {
    console.error(`  ❌ タカトミ公式 失敗: ${err.message}`);
  }
  return articles;
}

// ========================================
// 3. キタンクラブ公式（新商品ページ → 詳細ページ）
//    差分アクセス: 前回取得済みURLはcollected.jsonから復元してスキップ
// ========================================
async function collectFromKitan() {
  const articles = [];
  let browser;
  try {
    console.log("  📡 キタンクラブ公式");

    // 前回取得済みデータを読み込み（差分検出用）
    const collectedPath = path.join(__dirname, "../data/collected.json");
    let previousData = [];
    if (fs.existsSync(collectedPath)) {
      const allPrev = JSON.parse(fs.readFileSync(collectedPath, "utf-8"));
      previousData = allPrev.filter((a) => a.source === "キタンクラブ公式");
    }
    const previousUrls = new Set(previousData.map((a) => a.url));
    console.log(`    → 前回取得済み: ${previousUrls.size}件`);

    // キタンクラブはJSで動的読み込みなのでPuppeteerが必要
    browser = await puppeteer.launch({
      headless: "new",
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    const page = await browser.newPage();

    // 商品URLリストを取得
    console.log("    → 商品ページ一覧を取得中...");
    await page.goto("https://kitan.jp/products/", { waitUntil: "networkidle2", timeout: 30000 });

    const productLinks = await page.evaluate(() => {
      const links = [];
      document.querySelectorAll('a[href*="/products/"]').forEach((a) => {
        const href = a.href;
        if (href.match(/\/products\/[a-z0-9_-]+\/?$/i) &&
            !href.includes("/products_category/") &&
            !href.includes("/product_category/") &&
            href !== "https://kitan.jp/products/") {
          links.push(href);
        }
      });
      return [...new Set(links)];
    });

    // 新商品ページにも遷移して追加取得
    try {
      await page.goto("https://kitan.jp/product_category/newproduct/", { waitUntil: "networkidle2", timeout: 30000 });
      const newProductLinks = await page.evaluate(() => {
        const links = [];
        document.querySelectorAll('a[href*="/products/"]').forEach((a) => {
          const href = a.href;
          if (href.match(/\/products\/[a-z0-9_-]+\/?$/i) &&
              !href.includes("/products_category/") &&
              !href.includes("/product_category/") &&
              href !== "https://kitan.jp/products/") {
            links.push(href);
          }
        });
        return [...new Set(links)];
      });
      for (const link of newProductLinks) {
        if (!productLinks.includes(link)) productLinks.push(link);
      }
    } catch (err) {
      console.log(`    ⚠️ 新商品ページ遷移失敗（メインリストで続行）: ${err.message}`);
    }

    await page.close();

    // 差分検出：新規URLだけ詳細ページにアクセス
    const newUrls = productLinks.filter((url) => !previousUrls.has(url));
    console.log(`    → 全${productLinks.length}件中、新規: ${newUrls.length}件、既存: ${productLinks.length - newUrls.length}件`);

    // 前回取得済みデータはそのまま復元
    for (const prev of previousData) {
      articles.push(prev);
    }

    // 新規URLだけ詳細ページにアクセス
    if (newUrls.length > 0) {
      console.log(`    → ${newUrls.length}件の新規商品ページを取得中...`);
      const detailPage = await browser.newPage();

      for (let i = 0; i < newUrls.length; i++) {
        const url = newUrls[i];
        try {
          await detailPage.goto(url, { waitUntil: "networkidle2", timeout: 20000 });
          const html = await detailPage.content();
          const $ = cheerio.load(html);

          let name = $("h1").first().text().trim();
          if (!name) name = $("title").text().replace(/[｜|].*$/, "").trim();
          if (!name || name.length < 2) continue;

          // カテゴリタグ: ページ本文中のハッシュタグのみ取得
          // ※ナビゲーションの /products_category/ リンクは全ページ共通なので使わない
          //
          // script/style を先に落としてから本文を読むこと。
          // kitan.jp は WordPress で、絵文字ローダーのインラインJSに
          // CSSセレクタ "#wp-emoji-settings" が含まれる。素の $("body").text() だと
          // それがハッシュタグとして拾われ、detectBrand の第2段が未知タグを
          // そのままブランド名にするため、'wp-emoji-settings",t=document.querySelector(e);if(!(t'
          // というブランドと /brand/ ページが実際に生成された（商品10件・2026-09-01発見）。
          // 同じ壊れ方は wovn 翻訳ウィジェットでも起きており、除外リストへの
          // 個別追加で凌いでいた。JSやCSSからタグを拾わないのが本来の対処。
          const $body = $("body").clone();
          $body.find("script, style, noscript, template").remove();
          const categoryTags = [];
          const bodyText = $body.text();
          const hashMatches = bodyText.match(/#[^\s#<>]{2,}/g);
          if (hashMatches) {
            for (const tag of hashMatches) {
              const cleaned = tag.replace(/^#/, "").trim();
              // ナビ由来の一般的なカテゴリ名を除外
              if (!["新商品", "オリジナル", "企業コラボ", "キタンクラブオリジナル",
                    "カプセルトイ", "フィギュア", "アーティスト",
                    "wovn-translate-widget[wovn]"].includes(cleaned)) {
                categoryTags.push(cleaned);
              }
            }
          }

          const pageText = $.text();
          const priceMatch = pageText.match(/1回\s*(\d{2,4})\s*円/);
          const price = priceMatch ? parseInt(priceMatch[1]) : null;

          const typesMatch = pageText.match(/全\s*(\d+)\s*種/);
          const types = typesMatch ? parseInt(typesMatch[1]) : null;

          const relMatch = pageText.match(/(\d{4})年(\d{1,2})月(上旬|中旬|下旬|[\d]+日)/);
          let releaseWeek = "未定";
          if (relMatch) {
            releaseWeek = `${relMatch[1]}年${relMatch[2]}月 ${relMatch[3]}`;
          }

          let imageUrl = $('meta[property="og:image"]').attr("content") || null;
          if (!imageUrl) {
            const imgEl = $("img[src*='uploads']").first();
            imageUrl = imgEl.attr("src") || null;
          }

          const brand = detectBrand(name, [...new Set(categoryTags)]);

          articles.push({
            title: name,
            url,
            source: "キタンクラブ公式",
            imageUrl,
            images: imageUrl ? [imageUrl] : [],
            price,
            releaseWeek,
            brand,
            types,
          });

          console.log(`    ✅ [${i + 1}/${newUrls.length}] ${name}`);
        } catch (err) {
          console.error(`    ⚠️ ${url}: ${err.message}`);
        }

        await new Promise((r) => setTimeout(r, 800));
      }

      await detailPage.close();
    } else {
      console.log("    → 新規商品なし、前回データをそのまま使用");
    }
  } catch (err) {
    console.error(`  ❌ キタンクラブ公式 失敗: ${err.message}`);
  } finally {
    if (browser) await browser.close();
  }
  return articles;
}

// ========================================
// 4. Qualia公式（商品一覧ページ → 詳細ページ）
//    cheerioで解析。ページネーション /distinations/page/N/
// ========================================
async function collectFromQualia() {
  const articles = [];
  let browser;
  try {
    console.log("  📡 Qualia公式");

    // 前回取得済みデータを読み込み
    const collectedPath = path.join(__dirname, "../data/collected.json");
    let previousData = [];
    if (fs.existsSync(collectedPath)) {
      const allPrev = JSON.parse(fs.readFileSync(collectedPath, "utf-8"));
      previousData = allPrev.filter((a) => a.source === "Qualia公式");
    }
    const previousUrls = new Set(previousData.map((a) => a.url));
    console.log(`    → 前回取得済み: ${previousUrls.size}件`);

    browser = await puppeteer.launch({
      headless: "new",
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    // 一覧ページから商品リンクを取得（3ページ分=約30件）
    const productLinks = [];
    const listPage = await browser.newPage();
    for (let pg = 1; pg <= 3; pg++) {
      const listUrl = pg === 1
        ? "https://qualia-45.jp/distinations/"
        : `https://qualia-45.jp/distinations/page/${pg}/`;
      try {
        await listPage.goto(listUrl, { waitUntil: "networkidle2", timeout: 20000 });
        const html = await listPage.content();
        const $ = cheerio.load(html);
        $('a[href*="/distinations/"]').each((_, el) => {
          const href = $(el).attr("href");
          if (href && href.match(/\/distinations\/[a-z0-9_-]+\/?$/i)
              && !href.includes("/page/")
              && !productLinks.includes(href)) {
            const fullUrl = href.startsWith("http") ? href : `https://qualia-45.jp${href}`;
            productLinks.push(fullUrl);
          }
        });
      } catch (err) {
        console.log(`    ⚠️ 一覧ページ${pg}: ${err.message}`);
      }
    }
    await listPage.close();
    console.log(`    → 一覧から${productLinks.length}件の商品URLを検出`);

    // 差分検出
    const newUrls = productLinks.filter((url) => !previousUrls.has(url));
    console.log(`    → 新規: ${newUrls.length}件、既存: ${productLinks.length - newUrls.length}件`);

    // 前回データ復元
    for (const prev of previousData) {
      articles.push(prev);
    }

    // 新規URLだけ詳細ページにアクセス
    if (newUrls.length > 0) {
      const detailPage = await browser.newPage();
      for (let i = 0; i < newUrls.length; i++) {
        const url = newUrls[i];
        try {
          await detailPage.goto(url, { waitUntil: "networkidle2", timeout: 20000 });
          const html = await detailPage.content();
          const $ = cheerio.load(html);

          // 商品名
          let name = $("h2").first().text().trim() || $("h3").first().text().trim();
          if (!name) name = $("title").text().replace(/\s*\|.*$/, "").trim();
          if (!name || name.length < 2) continue;

          // 商品情報テキスト
          const pageText = $.text();

          // 発売日
          const relMatch = pageText.match(/発売日[：:]\s*(\d{4})年(\d{1,2})月/);
          let releaseWeek = "未定";
          if (relMatch) {
            releaseWeek = `${relMatch[1]}年${relMatch[2]}月`;
            // 上旬/中旬/下旬があれば追加
            const detailMatch = pageText.match(/発売日[：:].*?(\d{4})年(\d{1,2})月\s*(上旬|中旬|下旬)?/);
            if (detailMatch && detailMatch[3]) {
              releaseWeek += ` ${detailMatch[3]}`;
            }
          }

          // 価格・種類
          const priceMatch = pageText.match(/(\d{2,4})円/);
          const price = priceMatch ? parseInt(priceMatch[1]) : null;
          const typesMatch = pageText.match(/全\s*(\d+)\s*種/);
          const types = typesMatch ? parseInt(typesMatch[1]) : null;

          // 画像
          let imageUrl = $('meta[property="og:image"]').attr("content") || null;
          if (!imageUrl) {
            const imgEl = $("img[src*='wp-content']").first();
            imageUrl = imgEl.attr("src") || null;
          }

          const brand = detectBrand(name);

          articles.push({
            title: name,
            url,
            source: "Qualia公式",
            imageUrl,
            images: imageUrl ? [imageUrl] : [],
            price,
            releaseWeek,
            brand,
            types,
          });
          console.log(`    ✅ [${i + 1}/${newUrls.length}] ${name}`);
        } catch (err) {
          console.error(`    ⚠️ ${url}: ${err.message}`);
        }
        await new Promise((r) => setTimeout(r, 800));
      }
      await detailPage.close();
    } else {
      console.log("    → 新規商品なし、前回データをそのまま使用");
    }
  } catch (err) {
    console.error(`  ❌ Qualia公式 失敗: ${err.message}`);
  } finally {
    if (browser) await browser.close();
  }
  return articles;
}

// ========================================
// 5. ブシロードクリエイティブ公式（ブシカプ！サイト）
//    一覧ページ → 詳細ページ（カプセルトイのみ）
// ========================================
async function collectFromBushiroad() {
  const articles = [];
  const BASE = "https://capsule.bushiroad-creative.com";
  // このサイトはヘッドレスChromeをブロックし、puppeteerだと160バイトの空ページしか
  // 返さない（＝収集0件の原因だった）。サーバーサイドレンダリングなので
  // 通常のfetchなら完全なHTMLが取れる。速度・安定性の面でもこちらが良い。
  const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
  const getHtml = async (url) => {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  };

  try {
    console.log("  📡 ブシロードクリエイティブ公式");

    const collectedPath = path.join(__dirname, "../data/collected.json");
    let previousData = [];
    if (fs.existsSync(collectedPath)) {
      const allPrev = JSON.parse(fs.readFileSync(collectedPath, "utf-8"));
      previousData = allPrev.filter((a) => a.source === "ブシロードクリエイティブ公式");
    }
    const previousUrls = new Set(previousData.map((a) => a.url));
    console.log(`    → 前回取得済み: ${previousUrls.size}件`);

    // 一覧ページ（カプセルトイ、新着順）3ページ分
    // ページ送りのクエリは page ではなく pagenum（旧実装は page で2ページ目以降が
    // 常に1ページ目と同じ内容だった）
    const productLinks = [];
    for (let pg = 1; pg <= 3; pg++) {
      const listUrl =
        pg === 1
          ? `${BASE}/product/?gr=capsuletoy`
          : `${BASE}/product/?gr=capsuletoy&pagenum=${pg}`;
      try {
        const $ = cheerio.load(await getHtml(listUrl));
        $('a[href*="/product/"]').each((_, el) => {
          const href = $(el).attr("href");
          if (href && href.match(/\/product\/\d+\/?$/)) {
            const fullUrl = href.startsWith("http") ? href : `${BASE}${href}`;
            if (!productLinks.includes(fullUrl)) productLinks.push(fullUrl);
          }
        });
      } catch (err) {
        console.log(`    ⚠️ 一覧ページ${pg}: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    console.log(`    → 一覧から${productLinks.length}件の商品URLを検出`);

    const newUrls = productLinks.filter((url) => !previousUrls.has(url));
    console.log(`    → 新規: ${newUrls.length}件、既存: ${productLinks.length - newUrls.length}件`);

    for (const prev of previousData) {
      articles.push(prev);
    }

    for (let i = 0; i < newUrls.length; i++) {
      const url = newUrls[i];
      try {
        const $ = cheerio.load(await getHtml(url));

        // 商品名
        let name = $("h3").first().text().trim();
        if (!name) name = $("title").text().replace(/\s*[｜|].*$/, "").trim();
        if (!name || name.length < 2) continue;

        const pageText = $.text();

        // 発売日: "2026年9月下旬発売予定" / "2026年3月発売予定"
        const relMatch = pageText.match(/(\d{4})年(\d{1,2})月\s*(上旬|中旬|下旬)?/);
        let releaseWeek = "未定";
        if (relMatch) {
          releaseWeek = `${relMatch[1]}年${relMatch[2]}月`;
          if (relMatch[3]) releaseWeek += ` ${relMatch[3]}`;
        }

        // 価格: "500円 (税込)" / "500円"
        const priceMatch =
          pageText.match(/(\d{2,4})円\s*[\(（]?税込/) || pageText.match(/(\d{2,4})円/);
        const price = priceMatch ? parseInt(priceMatch[1]) : null;

        // 種類: "全5種"
        const typesMatch = pageText.match(/全\s*(\d+)\s*種/);
        const types = typesMatch ? parseInt(typesMatch[1]) : null;

        // 画像
        let imageUrl = $('meta[property="og:image"]').attr("content") || null;
        if (!imageUrl) {
          const imgEl = $("img[src*='wp-content']").first();
          imageUrl = imgEl.attr("src") || null;
        }

        articles.push({
          title: name,
          url,
          source: "ブシロードクリエイティブ公式",
          imageUrl,
          images: imageUrl ? [imageUrl] : [],
          price,
          releaseWeek,
          brand: detectBrand(name),
          types,
        });
        console.log(`    ✅ [${i + 1}/${newUrls.length}] ${name}`);
      } catch (err) {
        console.error(`    ⚠️ ${url}: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  } catch (err) {
    console.error(`  ❌ ブシロードクリエイティブ公式 失敗: ${err.message}`);
  }
  return articles;
}

// ========================================
// 6. ケンエレファント公式（KENELE STOREから取得）
//    ECサイトの商品一覧から取得
// ========================================
async function collectFromKenelephant() {
  const articles = [];
  let browser;
  try {
    console.log("  📡 ケンエレファント公式");

    const collectedPath = path.join(__dirname, "../data/collected.json");
    let previousData = [];
    if (fs.existsSync(collectedPath)) {
      const allPrev = JSON.parse(fs.readFileSync(collectedPath, "utf-8"));
      previousData = allPrev.filter((a) => a.source === "ケンエレファント公式");
    }
    const previousUrls = new Set(previousData.map((a) => a.url));
    console.log(`    → 前回取得済み: ${previousUrls.size}件`);

    browser = await puppeteer.launch({
      headless: "new",
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    // KENELE STOREのカプセルトイ商品一覧（ページ1〜3）
    const productLinks = [];
    const listPage = await browser.newPage();
    for (let pg = 1; pg <= 3; pg++) {
      const listUrl = `https://kenelestore.jp/collections/all?page=${pg}`;
      try {
        await listPage.goto(listUrl, { waitUntil: "networkidle2", timeout: 20000 });
        const html = await listPage.content();
        const $ = cheerio.load(html);
        $('a[href*="/products/"]').each((_, el) => {
          const href = $(el).attr("href");
          if (href && href.match(/\/products\/[a-z0-9-]+$/i)) {
            const fullUrl = `https://kenelestore.jp${href}`;
            if (!productLinks.includes(fullUrl)) productLinks.push(fullUrl);
          }
        });
      } catch (err) {
        console.log(`    ⚠️ 一覧ページ${pg}: ${err.message}`);
      }
    }
    await listPage.close();
    console.log(`    → 一覧から${productLinks.length}件の商品URLを検出`);

    const newUrls = productLinks.filter((url) => !previousUrls.has(url));
    console.log(`    → 新規: ${newUrls.length}件、既存: ${productLinks.length - newUrls.length}件`);

    for (const prev of previousData) {
      articles.push(prev);
    }

    if (newUrls.length > 0) {
      const detailPage = await browser.newPage();
      for (let i = 0; i < newUrls.length; i++) {
        const url = newUrls[i];
        try {
          await detailPage.goto(url, { waitUntil: "networkidle2", timeout: 20000 });
          const html = await detailPage.content();
          const $ = cheerio.load(html);

          // 商品名
          let name = $("h1").first().text().trim();
          if (!name) name = $("title").text().replace(/\s*[–—|].*$/, "").trim();
          if (!name || name.length < 2) continue;

          const pageText = $.text();

          // 発売日: "2026年3月頃発売予定" or "2026年6月頃"
          const relMatch = pageText.match(/(\d{4})年(\d{1,2})月\s*(頃|上旬|中旬|下旬)?/);
          let releaseWeek = "未定";
          if (relMatch) {
            releaseWeek = `${relMatch[1]}年${relMatch[2]}月`;
            if (relMatch[3] && relMatch[3] !== "頃") releaseWeek += ` ${relMatch[3]}`;
          }

          // 価格: Shopifyサイトなので "¥400" or "400円"
          const priceMatch = pageText.match(/[¥￥](\d{2,4})/) || pageText.match(/(\d{2,4})円/);
          const price = priceMatch ? parseInt(priceMatch[1]) : null;

          // 種類
          const typesMatch = pageText.match(/全\s*(\d+)\s*種/);
          const types = typesMatch ? parseInt(typesMatch[1]) : null;

          // 画像
          let imageUrl = $('meta[property="og:image"]').attr("content") || null;
          if (!imageUrl) {
            const imgEl = $("img[src*='cdn.shopify']").first();
            imageUrl = imgEl.attr("src") || null;
          }

          const brand = detectBrand(name);

          articles.push({
            title: name,
            url,
            source: "ケンエレファント公式",
            imageUrl,
            images: imageUrl ? [imageUrl] : [],
            price,
            releaseWeek,
            brand,
            types,
          });
          console.log(`    ✅ [${i + 1}/${newUrls.length}] ${name}`);
        } catch (err) {
          console.error(`    ⚠️ ${url}: ${err.message}`);
        }
        await new Promise((r) => setTimeout(r, 800));
      }
      await detailPage.close();
    } else {
      console.log("    → 新規商品なし、前回データをそのまま使用");
    }
  } catch (err) {
    console.error(`  ❌ ケンエレファント公式 失敗: ${err.message}`);
  } finally {
    if (browser) await browser.close();
  }
  return articles;
}

// ========================================
// 7. ターリン・インターナショナル（カプセルコレクション）／ 8. ピーナッツクラブ
//    どちらも「めじるし系」（マーカーチャーム等）だけを取り込む。
// ========================================
// 2026-12-17: /series/mejirushi の網羅のため追加（ユーザー判断）。
// 両社とも商品の大半はポーチ・雑貨などで、ブランド判定は「その他」になり item は noindex になる
// （7月に見送った理由。[[capsule-toy-makers-survey]]）。全部入れても網羅にならず薄いページが増えるだけなので、
// data/series.js の isMarkerCharm に当たる商品だけ詳細を取りに行く。
// 収集元の負荷を考え、一覧は新しい順の先頭だけ・詳細は新規URLだけ・間隔を空けて取る。
const NICHE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const NICHE_LIST_LIMIT = 100;

function previousOf(source) {
  const collectedPath = path.join(__dirname, "../data/collected.json");
  if (!fs.existsSync(collectedPath)) return [];
  return JSON.parse(fs.readFileSync(collectedPath, "utf-8")).filter((a) => a.source === source);
}

// 「2026年12月発売」「2026年11月登場」→「2026年12月」（ブシロードと同じ形）
function nicheReleaseWeek(text) {
  const m = (text || "").match(/(\d{4})年\s*(\d{1,2})月\s*(上旬|中旬|下旬)?/);
  if (!m) return "未定";
  return `${m[1]}年${m[2]}月${m[3] ? ` ${m[3]}` : ""}`;
}

// ターリンのサーバーは中間証明書（GlobalSign RSA OV SSL CA 2018）を送ってこない
// （自分の証明書を2回送っている）。ブラウザやWindowsのcurlは自動で補うが、Node は
// UNABLE_TO_VERIFY_LEAF_SIGNATURE で落ちる。検証は切らずに、その中間証明書だけを
// いつものルート証明書に足して使う。証明書はGlobalSign公開のもの（scripts/certs/、2028-11-21まで有効）。
// サーバー側が直れば不要になるが、足したままでも害はない。
let tarlinAgent = null;
function getJsonTarlin(url) {
  if (!tarlinAgent) {
    const pem = fs.readFileSync(path.join(__dirname, "certs/globalsign-rsa-ov-ssl-ca-2018.pem"), "utf-8");
    tarlinAgent = new https.Agent({ ca: [...tls.rootCertificates, pem] });
  }
  return new Promise((resolve, reject) => {
    const req = https.get(url, { agent: tarlinAgent, headers: { "User-Agent": NICHE_UA } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (body += c));
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.setTimeout(20000, () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

// ターリン: Strapi の API がそのまま公開されている（サイト自身の一覧もこれを叩いている）。
// 一覧APIには発売月・価格が無いので、名前で絞ってから詳細APIを取る。
async function collectFromTarlin() {
  const SOURCE = "ターリン公式";
  const BASE = "https://tarlin-capsule.jp";
  const articles = [];
  try {
    console.log("  📡 ターリン公式（めじるし系のみ）");
    const previousData = previousOf(SOURCE);
    const previousUrls = new Set(previousData.map((a) => a.url));
    articles.push(...previousData);

    const list = await getJsonTarlin(`${BASE}/api/products?_limit=${NICHE_LIST_LIMIT}&_sort=id:DESC`);
    const targets = list
      .filter((p) => isMarkerCharm(p.name))
      .map((p) => ({ id: p.id, url: `${BASE}/product/${p.id}` }))
      .filter((p) => !previousUrls.has(p.url));
    console.log(`    → 一覧${list.length}件中、めじるし系の新規${targets.length}件`);

    for (const t of targets) {
      try {
        const p = await getJsonTarlin(`${BASE}/api/products/${t.id}`);
        const name = (p.name || "").replace(/\s+/g, " ").trim();
        if (!name) continue;
        const img = p.mainimage && (p.mainimage.formats?.large?.url || p.mainimage.url);
        const imageUrl = img ? `${BASE}${img}` : null;
        articles.push({
          title: name,
          url: t.url,
          source: SOURCE,
          imageUrl,
          images: imageUrl ? [imageUrl] : [],
          price: typeof p.price === "number" ? p.price : null,
          releaseWeek: nicheReleaseWeek(p.description),
          brand: detectBrand(name),
          types: typeof p.kind === "number" ? p.kind : null,
        });
        console.log(`    ✅ ${name}`);
      } catch (err) {
        console.error(`    ⚠️ ${t.url}: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 800));
    }
  } catch (err) {
    console.error(`  ❌ ターリン公式 失敗: ${err.message}`);
  }
  return articles;
}

// ピーナッツクラブ: WordPress の REST API（カテゴリ4＝カプセルトイ）。
// 同じタイトル（「アクリルマーカーチャーム」が4件など）がキャラ違いで並ぶ。キャラ名はタイトルとは
// 別の欄にあり、APIでは取れないので詳細HTMLのパンくず直後から拾い、タイトルの前に付ける
// （付けないと下の重複排除で1件に潰れる）。価格・種類数は公式に載っていない。
async function collectFromPeanuts() {
  const SOURCE = "ピーナッツクラブ公式";
  const BASE = "https://www.peanuts-club.co.jp";
  const NOT_CHARA = new Set(["商品情報", "カプセルトイ", "アミューズメント", "プライズ", "キャラクターなし"]);
  const articles = [];
  try {
    console.log("  📡 ピーナッツクラブ公式（めじるし系のみ）");
    const previousData = previousOf(SOURCE);
    const previousUrls = new Set(previousData.map((a) => a.url));
    articles.push(...previousData);

    const res = await fetch(
      `${BASE}/wp-json/wp/v2/posts?categories=4&per_page=${NICHE_LIST_LIMIT}&_fields=id,link,title`,
      { headers: { "User-Agent": NICHE_UA } }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = await res.json();
    const decode = (s) => cheerio.load(`<p>${s}</p>`)("p").text().trim();
    const targets = list
      .map((p) => ({ url: p.link, title: decode(p.title?.rendered || "") }))
      .filter((p) => isMarkerCharm(p.title) && !previousUrls.has(p.url));
    console.log(`    → 一覧${list.length}件中、めじるし系の新規${targets.length}件`);

    for (const t of targets) {
      try {
        const r = await fetch(t.url, { headers: { "User-Agent": NICHE_UA } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const html = await r.text();
        const $ = cheerio.load(html);
        $("script, style").remove();
        // .text() は要素の境目に改行を入れないので、タグを改行に置き換えてから区切る（実体参照はcheerioで戻す）
        const bodyHtml = ($("body").html() || "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "\n");
        const tokens = cheerio.load(`<pre>${bodyHtml}</pre>`)("pre").text().split("\n").map((s) => s.trim()).filter(Boolean);
        const ti = tokens.indexOf(t.title);
        const chara = ti > 0 && !NOT_CHARA.has(tokens[ti - 1]) ? tokens[ti - 1] : null;
        const name = chara && !t.title.includes(chara) ? `${chara} ${t.title}` : t.title;
        const imgMatch = html.match(/https:\/\/www\.peanuts-club\.co\.jp\/[^"']*wp-content\/uploads\/[^"']+\.(?:jpe?g|png|webp)/i);
        const imageUrl = imgMatch ? imgMatch[0] : null;
        articles.push({
          title: name,
          url: t.url,
          source: SOURCE,
          imageUrl,
          images: imageUrl ? [imageUrl] : [],
          price: null,
          releaseWeek: nicheReleaseWeek(tokens.find((s) => /\d{4}年\s*\d{1,2}月.*登場/.test(s))),
          brand: detectBrand(name),
          types: null,
        });
        console.log(`    ✅ ${name}`);
      } catch (err) {
        console.error(`    ⚠️ ${t.url}: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 800));
    }
  } catch (err) {
    console.error(`  ❌ ピーナッツクラブ公式 失敗: ${err.message}`);
  }
  return articles;
}

// エスケイジャパン: 月別の一覧ページ（/capsule-toy/archive/YYYY/MM）と詳細HTMLから取る（2026-12-21追加）。
// サイトポリシーが掲載情報の無断使用を禁止しているので、画像は取り込まない（直リンクもしない）。
// 載せるのは商品名・発売月・価格・種類数・ラインナップ名の事実情報だけ。画像は楽天の商品画像
// （product.rakutenThumb）があれば表示する。許諾が取れたら imageUrl を入れれば公式画像に切り替わる。
// 先の月の商品は載らない（12/21時点で12月分まで）。
async function collectFromSkJapan() {
  const SOURCE = "エスケイジャパン公式";
  const TOP = "https://www.sk-japan.co.jp/capsule-toy";
  const articles = [];
  const wait = () => new Promise((r) => setTimeout(r, 800));
  const getPage = async (url) => {
    const r = await fetch(url, { headers: { "User-Agent": NICHE_UA } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return cheerio.load(await r.text());
  };
  try {
    console.log("  📡 エスケイジャパン公式（めじるし系のみ・画像なし）");
    const previousData = previousOf(SOURCE);
    const previousUrls = new Set(previousData.map((a) => a.url));
    articles.push(...previousData);

    // トップには直近2か月分が並ぶ。初回だけ、structure.js が残す6か月分まで月別ページをさかのぼる
    const $top = await getPage(TOP);
    const pages = [$top];
    if (previousData.length === 0) {
      const months = $top("option")
        .map((_, el) => $top(el).attr("value"))
        .get()
        .filter((v) => /\/capsule-toy\/archive\/\d{4}\/\d{2}$/.test(v || ""))
        .slice(2, 6);
      for (const m of months) {
        await wait();
        pages.push(await getPage(m));
      }
    }

    const list = new Map();
    for (const $ of pages) {
      $("a.card").each((_, el) => {
        const url = $(el).attr("href") || "";
        const name = $(el).find("p.c_brwn").text().replace(/\s+/g, " ").trim();
        if (url.startsWith(`${TOP}/archive/`) && name) list.set(url, name);
      });
    }
    // 0件はサイトの作りが変わった合図。黙って止まらないよう失敗として出す
    if (list.size === 0) throw new Error("一覧から商品を読み取れません（HTML構造の変更？）");
    const targets = [...list]
      .map(([url, name]) => ({ url, name }))
      .filter((p) => isMarkerCharm(p.name) && !previousUrls.has(p.url));
    console.log(`    → 一覧${list.size}件中、めじるし系の新規${targets.length}件`);

    for (const t of targets) {
      await wait();
      try {
        const $ = await getPage(t.url);
        const cell = (label) => {
          const td = $("table.table_detail tr")
            .filter((_, tr) => $(tr).find("th").text().trim() === label)
            .find("td");
          td.find("br").replaceWith("\n");
          return td.text();
        };
        const release = cell("発売日");
        const detail = cell("詳細");
        const price = detail.match(/([\d,]+)円/);
        const lineup = detail
          .split("\n")
          .map((s) => s.trim())
          .filter((s) => s.startsWith("・"))
          .map((s) => s.slice(1).trim())
          .filter(Boolean);
        articles.push({
          title: t.name,
          url: t.url,
          source: SOURCE,
          imageUrl: null,
          images: [],
          price: price ? Number(price[1].replace(/,/g, "")) : null,
          releaseWeek: nicheReleaseWeek(release),
          brand: detectBrand(t.name),
          types: extractTypes(detail),
          lineup: lineup.length ? lineup : null,
        });
        console.log(`    ✅ ${t.name}`);
      } catch (err) {
        console.error(`    ⚠️ ${t.url}: ${err.message}`);
      }
    }
  } catch (err) {
    console.error(`  ❌ エスケイジャパン公式 失敗: ${err.message}`);
  }
  return articles;
}

// スタンド・ストーンズ: WordPress の REST API（products_ss）で一覧、価格と発売月は詳細HTMLの表から取る（2026-12-21追加）。
// めじるし系と、BRAND_MAP で判定できる作品（鬼滅の刃「おねむたん」等）だけを取り込む。
// 残りは作家もの・ミニカー等で「その他」＝noindex になるため。
// 画像は許諾が無いので取り込まず、エスケイジャパンと同じく楽天から選ぶ（pick-gacha-images.js）。
// 種類数・ラインナップは公式に載っていない。
async function collectFromStandStones() {
  const SOURCE = "スタンド・ストーンズ公式";
  const BASE = "https://stasto.co.jp";
  const articles = [];
  try {
    console.log("  📡 スタンド・ストーンズ公式（めじるし系・登録ブランドのみ・画像なし）");
    const previousData = previousOf(SOURCE);
    const previousUrls = new Set(previousData.map((a) => a.url));
    articles.push(...previousData);

    // structure.js が6か月より前の発売を除外するので、それより古い登録は詳細も取りに行かない
    const after = new Date();
    after.setMonth(after.getMonth() - 7);
    const res = await fetch(
      `${BASE}/wp-json/wp/v2/products_ss?per_page=${NICHE_LIST_LIMIT}&after=${after.toISOString().slice(0, 19)}&_fields=link,title`,
      { headers: { "User-Agent": NICHE_UA } }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = (await res.json()).map((p) => ({
      url: p.link,
      name: cheerio.load(`<p>${p.title?.rendered || ""}</p>`)("p").text().replace(/\s+/g, " ").trim(),
    }));
    const targets = list.filter(
      (p) => p.name && !previousUrls.has(p.url) && (isMarkerCharm(p.name) || !GENERIC_BRANDS.has(detectBrand(p.name)))
    );
    console.log(`    → 一覧${list.length}件中、対象の新規${targets.length}件`);

    for (const t of targets) {
      try {
        const r = await fetch(t.url, { headers: { "User-Agent": NICHE_UA } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const $ = cheerio.load(await r.text());
        const cell = (label) =>
          $("tr").filter((_, tr) => $(tr).find("th").first().text().trim() === label).first().find("td").text();
        const price = cell("価格").match(/([\d,]+)\s*円/);
        articles.push({
          title: t.name,
          url: t.url,
          source: SOURCE,
          imageUrl: null,
          images: [],
          price: price ? Number(price[1].replace(/,/g, "")) : null,
          // 再販があると新しい月が先に並ぶので、先頭の月を使う
          releaseWeek: nicheReleaseWeek(cell("発売月")),
          brand: detectBrand(t.name),
          types: null,
        });
        console.log(`    ✅ ${t.name}`);
      } catch (err) {
        console.error(`    ⚠️ ${t.url}: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 800));
    }
  } catch (err) {
    console.error(`  ❌ スタンド・ストーンズ公式 失敗: ${err.message}`);
  }
  return articles;
}

// ========================================
// メイン実行
// ========================================
// バンダイの予約商品（ナムコパークス オンラインストアの「ガシャポン予約」売り場）。
//
// 2026-12-17: バンダイの新作は、発売の2〜6か月前にまずこの予約売り場にだけ出て、
// ガシャポン公式（gashapon.jp）のスケジュールに載るのは発売が近づいてから。
// collectFromBandai は gashapon.jp の前月〜来月しか見ないので、予約段階の商品を1件も拾えていなかった
// （予約売り場の新しい順123件のうち101件が未掲載、めじるし系24件。HUNTER×HUNTER すわらせ隊 キメラアント編など）。
//
// 同じ商品があとで gashapon.jp に載ったとき二重にならないよう、sourceUrl は最初から
// 「gashapon.jp の商品ページURL」にする（予約売り場の PRE_{JAN13} と gashapon.jp の jan_code={JAN13}000 は同じ番号）。
// gashapon.jp に載ると update.js が同じキーとして名前・発売週・画像を上書きする。予約売り場のURLは preorderUrl に持つ。
//
// 画像・文章: 売り場にはガシャポン公式と同じ「無断転用・転載お断り」の表記がある。
// 既存のバンダイ画像と同じく、コピーせず直リンクで表示する（lib/images.js・scripts/build-thumbs.js）。説明文は取らない。
// 負荷: 一覧は新しい順の3ページ（50件ずつ）、詳細は未収集の商品だけ1回30件まで、間隔を空けて取る。
const PREORDER_BASE = "https://parks2.bandainamco-am.co.jp";
const PREORDER_DETAIL_LIMIT = 30;

function parksTokens(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]*>/g, "\n")
    .split("\n")
    .map((t) => t.replace(/&amp;/g, "&").replace(/&copy;/g, "©").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}
const tokenAfter = (tokens, label) => {
  const i = tokens.indexOf(label);
  return i >= 0 ? tokens[i + 1] || null : null;
};

async function collectFromBandaiPreorder() {
  const SOURCE = "バンダイ予約";
  const articles = [];
  try {
    console.log("  📡 ナムコパークス（ガシャポン予約）");
    const previousData = previousOf(SOURCE);
    articles.push(...previousData);
    const known = new Set(previousData.map((a) => a.url));
    const productsPath = path.join(__dirname, "../data/products.json");
    if (fs.existsSync(productsPath)) {
      for (const p of JSON.parse(fs.readFileSync(productsPath, "utf-8"))) if (p.sourceUrl) known.add(p.sourceUrl);
    }

    const now = new Date();
    const thisMonth = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}`;
    const listed = new Map();
    for (let page = 1; page <= 3; page++) {
      const url = `${PREORDER_BASE}/category/GASHAPON_PREORDER/?SEARCH_MAX_ROW_LIST=50&item_list_mode=1&sort_order=1&request=page&next_page=${page}`;
      const res = await fetch(url, { headers: { "User-Agent": NICHE_UA } });
      if (!res.ok) throw new Error(`一覧 HTTP ${res.status}`);
      const html = await res.text();
      const re = /PRE_(\d{13})\.html"[^>]*title="([^"]+)"/g;
      let m;
      while ((m = re.exec(html)) !== null) {
        if (listed.has(m[1])) continue;
        const seg = html.slice(m.index, m.index + 2500);
        const month = (seg.match(/(20\d\d\/\d\d)\/01/) || [])[1] || null;
        listed.set(m[1], { jan: m[1], month });
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    // 発売月が今月以降のものだけ（過去の予約分は gashapon.jp 側で拾える）
    const targets = [...listed.values()]
      .filter((x) => x.month && x.month >= thisMonth)
      .map((x) => ({ ...x, url: `https://gashapon.jp/products/detail.php?jan_code=${x.jan}000` }))
      .filter((x) => !known.has(x.url));
    console.log(`    → 一覧${listed.size}件中、今月以降で未収集${targets.length}件（今回は最大${PREORDER_DETAIL_LIMIT}件）`);

    for (const t of targets.slice(0, PREORDER_DETAIL_LIMIT)) {
      const preorderUrl = `${PREORDER_BASE}/category/GASHAPON_PREORDER/PRE_${t.jan}.html`;
      try {
        const res = await fetch(preorderUrl, { headers: { "User-Agent": NICHE_UA } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const html = await res.text();
        const tokens = parksTokens(html);
        const title = (html.match(/<title>([^|<]+)/) || [])[1];
        const name = (title || "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
        if (!name) continue;

        const priceTok = tokens[tokens.indexOf("1回／") + 1] || "";
        const price = Number((priceTok.match(/([\d,]+)円/) || [])[1]?.replace(/,/g, "")) || null;
        const typesTok = tokenAfter(tokens, "種類数") || "";
        const types = Number((typesTok.match(/全(\d+)種/) || [])[1]) || null;
        const size = (tokenAfter(tokens, "商品サイズ") || "").replace(/※.*/, "").trim() || null;
        const delivery = tokenAfter(tokens, "お届け時期") || "";
        const deadlineTok = tokenAfter(tokens, "販売終了") || "";
        const dl = deadlineTok.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
        const preorderDeadline = dl ? `${dl[1]}-${dl[2].padStart(2, "0")}-${dl[3].padStart(2, "0")}` : null;
        // ラインナップ: 各キャラ名の直後に「当選率xx%」が並ぶ
        const lineup = [];
        tokens.forEach((tok, i) => {
          if (/^当選率/.test(tok) && tokens[i - 1] && !lineup.includes(tokens[i - 1])) lineup.push(tokens[i - 1]);
        });
        // 画像: この商品のフォルダ（PRE_{JAN}）の画像。_main を先頭に
        const imgs = [...new Set((html.match(new RegExp(`/client_info/BNAM_LBC_EC/itemimage/PRE_${t.jan}/[^"'\\s)]+\\.(?:jpg|jpeg|png|webp)`, "gi")) || []))]
          .map((p) => `${PREORDER_BASE}${p}`)
          .sort((a, b) => (/_main\./.test(b) ? 1 : 0) - (/_main\./.test(a) ? 1 : 0));

        articles.push({
          title: name,
          url: t.url,
          source: SOURCE,
          imageUrl: imgs[0] || null,
          images: imgs,
          price,
          releaseWeek: nicheReleaseWeek(delivery) !== "未定" ? nicheReleaseWeek(delivery) : `${t.month.slice(0, 4)}年${Number(t.month.slice(5))}月`,
          brand: detectBrand(name),
          types,
          size,
          lineup: lineup.length ? lineup : null,
          preorderUrl,
          preorderDeadline,
        });
        console.log(`    ✅ ${name}（${t.month}）`);
      } catch (err) {
        console.error(`    ⚠️ ${preorderUrl}: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  } catch (err) {
    console.error(`  ❌ ナムコパークス（ガシャポン予約）失敗: ${err.message}`);
  }
  return articles;
}

async function main() {
  console.log("🏪 ガチャなう データ収集 v6\n");

  const results = {};

  console.log("[1/4] バンダイ ガシャポン公式");
  results.bandai = await collectFromBandai();
  console.log(`  → ${results.bandai.length}件\n`);

  console.log("[2/4] タカラトミーアーツ公式");
  results.takaratomy = await collectFromTakaraTomy();
  console.log(`  → ${results.takaratomy.length}件\n`);

  console.log("[3/4] キタンクラブ公式");
  results.kitan = await collectFromKitan();
  console.log(`  → ${results.kitan.length}件\n`);

  console.log("[4/4] ブシロードクリエイティブ公式");
  results.bushiroad = await collectFromBushiroad();
  console.log(`  → ${results.bushiroad.length}件\n`);

  console.log("[5/6] ターリン公式（めじるし系のみ）");
  results.tarlin = await collectFromTarlin();
  console.log(`  → ${results.tarlin.length}件\n`);

  console.log("[6/6] ピーナッツクラブ公式（めじるし系のみ）");
  results.peanuts = await collectFromPeanuts();
  console.log(`  → ${results.peanuts.length}件\n`);

  console.log("エスケイジャパン公式（めじるし系のみ・画像なし）");
  results.skJapan = await collectFromSkJapan();
  console.log(`  → ${results.skJapan.length}件\n`);

  console.log("スタンド・ストーンズ公式（めじるし系・登録ブランドのみ・画像なし）");
  results.standStones = await collectFromStandStones();
  console.log(`  → ${results.standStones.length}件\n`);

  console.log("[7/7] バンダイ予約（ナムコパークス）");
  results.bandaiPreorder = await collectFromBandaiPreorder();
  console.log(`  → ${results.bandaiPreorder.length}件\n`);

  // Qualia: /distinations/ が公式トップへリダイレクトされるようになり実装が無効。
  //   復活させるには一覧ページのURL特定からやり直しが必要。
  // ケンエレファント: 収集は動くが、実測で73件中72件が「その他」判定（内藤ルネ・
  //   手塚治虫・月刊漫画ガロ等の作家系ニッチが中心）で noindex になるため見送り。
  // どちらも scripts 内に実装は残してある。
  // console.log("Qualia公式"); results.qualia = await collectFromQualia();
  // console.log("ケンエレファント公式"); results.kenelephant = await collectFromKenelephant();

  const all = [
    ...results.bandai,
    ...results.takaratomy,
    ...results.kitan,
    ...results.bushiroad,
    ...results.tarlin,
    ...results.peanuts,
    ...results.skJapan,
    ...results.standStones,
    // 予約は最後。同じ商品が gashapon.jp 側でも取れたら、上の重複排除と structure.js で gashapon.jp 側が残る
    ...results.bandaiPreorder,
  ];

  // 重複排除
  const seen = new Set();
  const unique = all.filter((a) => {
    const key = a.title.trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  console.log("─".repeat(40));
  console.log(`✅ 合計: ${unique.length}件（重複排除後）`);
  console.log(`   バンダイ公式: ${results.bandai.length}件`);
  console.log(`   タカトミ公式: ${results.takaratomy.length}件`);
  console.log(`   キタンクラブ公式: ${results.kitan.length}件`);
  console.log(`   ブシロード公式: ${results.bushiroad.length}件`);
  console.log(`   ターリン公式: ${results.tarlin.length}件`);
  console.log(`   ピーナッツクラブ公式: ${results.peanuts.length}件`);
  console.log(`   エスケイジャパン公式: ${results.skJapan.length}件`);
  console.log(`   スタンド・ストーンズ公式: ${results.standStones.length}件`);
  console.log(`   バンダイ予約: ${results.bandaiPreorder.length}件`);

  const outputPath = path.join(__dirname, "../data/collected.json");
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(unique, null, 2), "utf-8");
  console.log(`\n💾 ${outputPath} に保存しました`);
}

main().catch(console.error);
