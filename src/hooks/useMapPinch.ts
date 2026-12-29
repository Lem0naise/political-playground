import { useRef, type PointerEvent } from 'react';

type Point = { x: number; y: number };
type MapPointer = PointerEvent<SVGSVGElement>;

function measure(points: Map<number, Point>) {
  const [a, b] = points.values();
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}

/** Consume both fingers until the last one lifts so a pinch cannot select a district. */
export function useMapPinch(
  zoom: (svg: SVGSVGElement, scale: number, from: Point, to: Point) => void,
  cancelDrag?: () => void,
) {
  const pointers = useRef(new Map<number, Point>());
  const pinched = useRef(false);
  function end(event: MapPointer) {
    if (pointers.current.delete(event.pointerId) && pinched.current) event.stopPropagation();
  }
  return {
    onPointerDownCapture(event: MapPointer) {
      if (event.pointerType !== 'touch') return;
      const points = pointers.current;
      if (!points.size) pinched.current = false;
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (points.size < 2) return;
      pinched.current = true;
      cancelDrag?.();
      event.currentTarget.setPointerCapture(event.pointerId);
      event.stopPropagation();
    },
    onPointerMoveCapture(event: MapPointer) {
      const points = pointers.current;
      if (!points.has(event.pointerId)) return;
      const before = points.size === 2 ? measure(points) : null;
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (!pinched.current) return;
      event.stopPropagation();
      if (!before) return;
      const after = measure(points);
      zoom(event.currentTarget, after.distance / before.distance, before, after);
    },
    onPointerUpCapture: end,
    onPointerCancelCapture: end,
    onLostPointerCapture: end,
    onClickCapture(event: React.MouseEvent<SVGSVGElement>) {
      if (pinched.current && event.detail && (event.nativeEvent as globalThis.PointerEvent).pointerType !== 'mouse') {
        event.stopPropagation();
      }
    },
  };
}
