export const sparklePath =
  'M12 0C12.8 7 17 11.2 24 12C17 12.8 12.8 17 12 24C11.2 17 7 12.8 0 12C7 11.2 11.2 7 12 0Z';

interface Spot {
  left: string;
  top: number;
  size: number;
  color?: string;
}

// Twinkling stars, placed inside the nearest positioned ancestor.
export default function Sparkles({ spots }: { spots: Spot[] }) {
  return spots.map(({ left, top, size, color = '#C99A3E' }, index) => (
    <svg
      key={index}
      className="w-sparkle"
      style={{ left, top }}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        className="w-twinkle"
        style={{ animationDelay: `-${String(index * 1.4)}s` }}
        d={sparklePath}
        fill={color}
      />
    </svg>
  ));
}
