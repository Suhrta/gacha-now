#!/usr/bin/env node
/**
 * GA4 から商品ごとの閲覧数・購入導線クリック数を取得して data/popularity.json に書く。
 *
 * 使うイベント（どちらも ReceiptPaper.jsx が送っている）:
 *   receipt_view    … レシート表示（トップ等のモーダル + 商品ページ）。item_id 付き
 *   affiliate_click … 楽天/Amazon への購入導線クリック。item_id 付き
 * item_id は 2026-07-22 に GA4 のカスタムディメンション登録済み（customEvent:item_id）。
 *
 * 認証: サービスアカウントの鍵JSONを環境変数 GA4_SA_KEY に丸ごと入れる。
 *       依存を増やさないため、JWT の署名とトークン取得は node:crypto で自前で行う。
 * 鍵が無い・API が失敗した場合は既存の popularity.json を残して exit 0
 * （並び替えが1日古くなるだけで、パイプラインを止める理由にならない）。
 *
 * 数えるのは回数（eventCount）ではなく人数（totalUsers）。回数だと1人の連打で順位が動く
 * （2026-11-29、ウマ娘のキーホルダーが閲覧3回・クリック7回で13位に入った）。
 * views = その商品のレシートを開いた人数、clicks = 通販へ飛んだ人数。
 * totals は行の人数の単純合計（同じ人が複数商品を見ると重複する）で、全体平均のクリック率にだけ使う。
 *
 * 出力: { updatedAt, windowDays, metric: "users", totals: {views, clicks}, items: { [id]: [views, clicks] } }
 * スコアの計算は lib/popularity.js 側で行う（ここは生の数字だけを持つ）。
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PROPERTY_ID = "526489553"; // GA4「ガチャなう」
// 既定14日。28日だと今週の伸びが先月分に薄まり（2026-11-29、HUNTER×HUNTERは28日のクリック39件の
// 半分以上が直近7日だった）、7日だと件数が少なく順位がぶれる。間を取っている。
// Popularity Check から別の期間を見るときだけ POPULARITY_DAYS で変える
const WINDOW_DAYS = Number(process.env.POPULARITY_DAYS) || 14;
const OUT = path.join(__dirname, "..", "data", "popularity.json");

function b64url(buf) {
  return Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function getAccessToken(key) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({
      iss: key.client_email,
      scope: "https://www.googleapis.com/auth/analytics.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const jwt = `${header}.${claim}.${b64url(signer.sign(key.private_key))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  if (!res.ok) throw new Error(`token ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()).access_token;
}

async function runReport(token) {
  const rows = [];
  const limit = 10000;
  for (let offset = 0; ; offset += limit) {
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${PROPERTY_ID}:runReport`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        // 当日分は集計途中なので含めない
        dateRanges: [{ startDate: `${WINDOW_DAYS}daysAgo`, endDate: "yesterday" }],
        dimensions: [{ name: "eventName" }, { name: "customEvent:item_id" }],
        metrics: [{ name: "totalUsers" }],
        dimensionFilter: {
          filter: { fieldName: "eventName", inListFilter: { values: ["receipt_view", "affiliate_click"] } },
        },
        limit,
        offset,
      }),
    });
    if (!res.ok) throw new Error(`runReport ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    rows.push(...(data.rows || []));
    if (rows.length >= (data.rowCount || 0) || !(data.rows || []).length) break;
  }
  return rows;
}

async function main() {
  const raw = process.env.GA4_SA_KEY;
  if (!raw) {
    console.log("GA4_SA_KEY が無いのでスキップ（既存の popularity.json を使う）");
    return;
  }
  let key;
  try {
    key = JSON.parse(raw);
  } catch {
    console.log("GA4_SA_KEY がJSONとして読めないのでスキップ");
    return;
  }

  try {
    const token = await getAccessToken(key);
    const rows = await runReport(token);

    const items = {};
    const totals = { views: 0, clicks: 0 };
    for (const r of rows) {
      const event = r.dimensionValues[0].value;
      const id = r.dimensionValues[1].value;
      const count = Number(r.metricValues[0].value) || 0;
      if (!id || id === "(not set)") continue;
      const slot = (items[id] ||= [0, 0]);
      if (event === "receipt_view") {
        slot[0] += count;
        totals.views += count;
      } else {
        slot[1] += count;
        totals.clicks += count;
      }
    }

    const out = { updatedAt: new Date().toISOString(), windowDays: WINDOW_DAYS, metric: "users", totals, items };
    fs.writeFileSync(OUT, JSON.stringify(out) + "\n");
    console.log(
      `popularity.json: ${Object.keys(items).length}商品 / 閲覧${totals.views}人 / クリック${totals.clicks}人（直近${WINDOW_DAYS}日・商品ごとの人数の合計）`
    );
  } catch (e) {
    console.log(`GA4取得に失敗したのでスキップ: ${e.message}`);
  }
}

main();
