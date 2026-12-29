import { useRef, useState, type ReactNode } from 'react';
import { useMapPinch } from '@/hooks/useMapPinch';

interface Props {
  className: string;
  label: string;
  children: ReactNode;
}

/** All non-Atlas election maps share a 1000 by 700 coordinate system. */
export default function ZoomableMapSvg({ className, label, children }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const pinch = useMapPinch((svg, scale, from, to) => {
    const matrix = svg.getScreenCTM()?.inverse();
    if (!matrix) return;
    const point = new DOMPoint(from.x, from.y).matrixTransform(matrix);
    const target = new DOMPoint(to.x, to.y).matrixTransform(matrix);
    const box = svg.viewBox.baseVal;
    const width = Math.min(1000, Math.max(80, box.width / scale));
    const height = width * 0.7;
    const x = Math.max(0, Math.min(1000 - width, point.x - (target.x - box.x) * width / box.width));
    const y = Math.max(0, Math.min(700 - height, point.y - (target.y - box.y) * height / box.height));
    svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
    setZoomed(width < 1000);
  });

  return (
    <>
      <svg ref={svgRef} {...pinch} style={{ touchAction: 'none' }}
        viewBox="0 0 1000 700" role="img" aria-label={label} className={className}>
        {children}
      </svg>
      {zoomed && <button type="button" className="site-btn-secondary" onClick={() => {
        svgRef.current?.setAttribute('viewBox', '0 0 1000 700');
        setZoomed(false);
      }}>Reset zoom</button>}
    </>
  );
}
