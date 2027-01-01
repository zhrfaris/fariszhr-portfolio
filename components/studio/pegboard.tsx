import type { Ref } from "react";

type Layers = { panels: Ref<HTMLDivElement>; grain: Ref<HTMLDivElement>; micro: Ref<HTMLDivElement> };

export function Pegboard({ layers }: { layers?: Layers }) {
  return (
    <>
      <div className="honey-board" aria-hidden="true">
        <div ref={layers?.grain} className="honey-grain" />
        <div className="honey-shade" />
        <div ref={layers?.micro} className="honey-micro" />
        <div ref={layers?.panels} className="honey-panels" />
      </div>
      <div className="honey-window" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => <i key={i} />)}
      </div>
    </>
  );
}
