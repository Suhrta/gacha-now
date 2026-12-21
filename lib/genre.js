// 商品のジャンル判定（シリーズページの絞り込み用）。
//
// 2026-12-16: /series/mejirushi にトップと同じような絞り込みを付けるとき、
// ブランドでは絞れなかった。143件でブランドが64種、うち45種が1件だけで、
// 最大は「その他」51件（36%）。タブにすると先頭が未分類、残りは押しても1件しか出ない。
// （9/8に「ブランド絞り込みは入れない」と判断した理由と同じ。[[mejirushi-query-intents]]）
// そこで64ブランドを6ジャンルに束ねる。
//
// 判定はキーワード（ブランド名と商品名の両方を見る）。上から順に最初に当たったものを採る。
// 当たらなければ「その他」。分類用のAPIは使わない（ユーザー判断、12/16）。
// 新しいIPが入ってきて「その他」が増えたら、ここに1語足す。
//
// 並び順に意味がある:
//  - 企業コラボを先に見る（「LOTTEチョコレート」等。キャラ扱いにしない）
//  - ゲームをアニメより先に見る（「ペルソナ」「ソニック」はアニメ化もあるが入口はゲーム）
//  - 海外をキャラクターより先に見る（「ピーターラビット」「ひつじのショーン」）
export const GENRES = [
  {
    key: "collab",
    label: "企業・食品コラボ",
    words: [
      "LOTTE", "ロッテ", "森永", "明治", "グリコ", "UCC", "日清", "チロルチョコ", "カルビー",
      "不二家", "サントリー", "キッコーマン", "ヤクルト", "NO MORE映画泥棒", "踊る大捜査線", "JAPAN",
      "シーズンコレクション",
    ],
  },
  {
    key: "game",
    label: "ゲーム",
    words: [
      "カービィ", "マリオ", "ペルソナ", "モンスターハンター", "どうぶつの森", "刀剣乱舞", "ソニック",
      "ピクミン", "サルゲッチュ", "Poppy Playtime", "魔法使いの夜", "ポケモン", "ポケットモンスター",
      "ゼルダ", "スプラトゥーン", "ドラゴンクエスト", "ファイナルファンタジー", "あんさんぶる",
      "ブルーアーカイブ", "原神", "ウマ娘", "学園アイドルマスター", "アイドルマスター", "角醒ハンター",
    ],
  },
  {
    key: "idol",
    label: "アイドル・音楽・VTuber",
    words: [
      "初音ミク", "すとぷり", "TWICE", "騎士X", "Knight X", "ホロライブ", "hololive", "にじさんじ",
      "BTS", "SEVENTEEN", "BE:FIRST", "JO1", "FIM'S CLUB", "FIM’S CLUB", "ReGLOSS",
    ],
  },
  {
    key: "overseas",
    label: "ディズニー・海外",
    words: [
      "ディズニー", "Disney", "ピクサー", "トイ・ストーリー", "ハリー・ポッター", "マーベル", "MARVEL",
      "スター・ウォーズ", "トムとジェリー", "パワーパフガールズ", "スポンジ・ボブ", "ひつじのショーン",
      "ピーターラビット", "パウ・パトロール", "ファービー", "スヌーピー", "PEANUTS", "ミッフィー", "miffy",
      "おさるのジョージ", "はらぺこあおむし", "セサミストリート", "ムーミン", "Spookiz", "うっかりペネロペ",
    ],
  },
  {
    key: "anime",
    label: "アニメ・マンガ・特撮",
    words: [
      "クレヨンしんちゃん", "プリキュア", "おジャ魔女どれみ", "カードキャプターさくら", "夏目友人帳",
      "ケロロ軍曹", "ドラえもん", "名探偵コナン", "アイカツ", "ハイキュー", "HUNTER×HUNTER", "銀魂",
      "サマーウォーズ", "ジョジョ", "ガンダム", "妖怪ウォッチ", "アイプリ", "コジコジ", "仮面ライダー",
      "ウルトラマン", "スーパー戦隊", "薬屋のひとりごと", "コードギアス", "忍たま", "BANANA FISH",
      "遊戯王", "遊☆戯☆王", "イナズマイレブン",
      "けいおん", "オトメン", "ゲゲゲの鬼太郎", "とんがり帽子のアトリエ", "メイドインアビス", "タコピー",
      "クレヨン王国", "らんま", "デジモン", "NANA", "ワンピース", "ONE PIECE", "呪術廻戦", "鬼滅の刃",
      "僕のヒーローアカデミア", "ヒロアカ", "SPY×FAMILY", "葬送のフリーレン", "推しの子", "転スラ",
      "エヴァンゲリオン", "セーラームーン", "ちびまる子", "D.Gray-man", "D.Gray", "文豪ストレイドッグス",
      "ドラゴンボール", "ブルーロック", "チェンソーマン", "TVアニメ", "アニメ",
    ],
  },
  {
    key: "character",
    label: "キャラクター・ファンシー",
    words: [
      "サンリオ", "キティ", "クロミ", "シナモロール", "ポムポムプリン", "マイメロ", "パンダの穴",
      "たまごっち", "お文具", "お茶犬", "ほっぺちゃん", "にしむらゆうじ", "うちの3姉妹", "Lil ala mode",
      "モリゾー", "MINITEEN", "よこみぞゆり", "ナルミヤ", "エンジェルブルー", "コラショ", "パンどろぼう",
      "まちぼうけ", "みいつけた", "ちいかわ", "すみっコ", "リラックマ", "トミカ", "うさまる", "もちにゃみ",
      "Sassy", "ねこちゃあぁぁん", "ぽぼっと", "しばんばん", "まんまる", "カピバラさん", "mojojojo",
      "SIROCARA", "ジャージカップル", "森チャック", "メロとタビ", "DAISUKE KONDO", "ロボット パルタ",
      "べこ", "タヌキとキツネ", "おぱんちゅうさぎ", "ぼのぼの", "パペットスンスン", "んぽちゃむ",
    ],
  },
];

export const OTHER_GENRE = { key: "other", label: "その他" };

const BY_KEY = Object.fromEntries([...GENRES, OTHER_GENRE].map((g) => [g.key, g]));

export function genreOf(product) {
  const text = `${product.brand || ""} ${product.name || ""}`;
  for (const g of GENRES) {
    if (g.words.some((w) => text.includes(w))) return g.key;
  }
  return OTHER_GENRE.key;
}

export function genreLabel(key) {
  return (BY_KEY[key] || OTHER_GENRE).label;
}

// カードの画像に重ねるタグ用の短い名前（components/ProductCard.jsx）
const SHORT = { collab: "コラボ", game: "ゲーム", idol: "アイドル・音楽", overseas: "海外キャラ", anime: "アニメ・マンガ", character: "キャラクター", other: "その他" };
export function genreShortLabel(key) {
  return SHORT[key] || SHORT.other;
}

// 一覧に実在するジャンルだけを件数つきで返す（0件のタブは出さない）。
// 並びは件数の多い順、「その他」は末尾に固定。
export function genreCounts(items) {
  const counts = {};
  for (const p of items) {
    const k = genreOf(p);
    counts[k] = (counts[k] || 0) + 1;
  }
  return Object.entries(counts)
    .filter(([k]) => k !== OTHER_GENRE.key)
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({ key, label: genreLabel(key), count }))
    .concat(counts[OTHER_GENRE.key] ? [{ ...OTHER_GENRE, count: counts[OTHER_GENRE.key] }] : []);
}
