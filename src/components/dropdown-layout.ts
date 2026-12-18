export type DropdownAnchor = { x: number; y: number; width: number; height: number };

export function getDropdownLayout(
  anchor: DropdownAnchor,
  viewport: { width: number; height: number },
  desiredHeight: number,
  minWidth: number,
  topInset: number,
  bottomInset: number,
) {
  const margin = 8;
  const top = topInset + margin;
  const bottom = Math.max(top, viewport.height - bottomInset - margin);
  const below = Math.max(0, bottom - (anchor.y + anchor.height));
  const above = Math.max(0, anchor.y - top);
  const opensBelow = below >= desiredHeight || below >= above;
  const height = Math.min(desiredHeight, opensBelow ? below : above, bottom - top);
  const width = Math.min(Math.max(anchor.width, minWidth), Math.max(0, viewport.width - 2 * margin));
  const desiredTop = opensBelow ? anchor.y + anchor.height : anchor.y - height;
  return {
    left: Math.max(margin, Math.min(anchor.x, viewport.width - margin - width)),
    top: Math.max(top, Math.min(desiredTop, bottom - height)),
    width,
    height,
  };
}
