// 「発売前」「発売中」のバッジ（2026-12-18）。発売週だけだと今日の時点で買えるのか分からなかった。
// 判定は lib/release.js の isReleased（年をまたいでも正しいもの）。商品ページ・シリーズの見出しでも使う。
export default function ReleaseBadge({ label, className = "" }) {
  const before = label === "発売前";
  return (
    <span
      className={`inline-block font-sans text-[10px] font-bold leading-none px-1.5 py-[3px] rounded ${className}`}
      style={before ? { background: "#FFF4E0", color: "#B45309", border: "1px solid #F3D39B" } : { background: "#E9F5EC", color: "#2F6B45", border: "1px solid #BFDFC9" }}
    >
      {label}
    </span>
  );
}
