// 楽天市場「5と0のつく日」（毎月 5・10・15・20・25・30日、日本時間 0:00〜23:59）かどうか。
// 公式: https://event.rakuten.co.jp/card/pointday/ （2026-12-19 確認）
//   条件は「楽天カード払い」と「当日のエントリー」。予告なく変更・中止されうるので、
//   表示の文言に倍率（いまは合計4倍）は書かない。
// 商品ページは ISR で作り置きされるため、サーバー側では呼ばず、必ず端末側（useEffect）で判定すること。
export function isRakutenPointDay(now = Date.now()) {
  const day = new Date(now + 9 * 3600 * 1000).getUTCDate();
  return day % 5 === 0;
}
