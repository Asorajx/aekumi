import { usePicked } from '../core/selection'


/* =========================
   What is picked
   ========================= */

// Whether more than one box or line is picked. Then none of them shows its arrows, anchors or toolbar.
// It reads the list of what is picked, which changes only when the picking does, so a drag does not draw every line again.
export function useSeveralPicked(diagramId: string) {
  return usePicked(diagramId).length > 1
}
