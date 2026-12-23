"use client";
import { Fragment, useState } from "react";
import GachaMachine from "../../components/GachaMachine";
import ReceiptPaper from "../../components/ReceiptPaper";

export default function ThisWeekList({ items }) {
  const [selected, setSelected] = useState(null);
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 relative z-[1]">
        {items.map((p, i) => (
          <Fragment key={p.id}>
            <GachaMachine product={p} index={i} onClick={setSelected} />
          </Fragment>
        ))}
      </div>
      {selected && <ReceiptPaper product={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
