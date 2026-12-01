"use client";

import { useShallow } from "zustand/react/shallow";
import { DropZoneProps } from "../DropZone/types";
import { useAppStore } from "../../store";
import { SlotRenderPure } from "./server";
export * from "./server";

export const ContextSlotRender = ({
  componentId,
  zone,
  ...slotProps
}: {
  componentId: string;
  zone: string;
} & Omit<DropZoneProps, "zone">) => {
  const config = useAppStore((s) => s.config);
  const metadata = useAppStore((s) => s.metadata);
  const slotContent = useAppStore(
    useShallow((s) => {
      const indexes = s.state.indexes;

      const contentIds =
        indexes.zones[`${componentId}:${zone}`]?.contentIds ?? [];

      // Use `data`, not `flatData`: components need their nested props
      // (e.g. object fields) unflattened
      return contentIds.map((contentId) => indexes.nodes[contentId].data);
    })
  );

  // Spread slot props first, so `content` from the store wins over the
  // `content` the slot transform passes in (which can be empty here)
  return (
    <SlotRenderPure
      {...slotProps}
      zone={zone}
      content={slotContent}
      config={config}
      metadata={metadata}
    />
  );
};
