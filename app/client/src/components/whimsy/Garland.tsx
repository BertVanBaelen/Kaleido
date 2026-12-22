const links = (count: number, start: number, step: number, middle: number, sag: number) =>
  Array.from({ length: count }, (_, index) => {
    const x = start + index * step;
    const offset = (x - 195) / 195;
    return {
      x,
      y: middle - sag * offset ** 2,
      turn: (Math.atan((-2 * sag * offset) / 195) * 180) / Math.PI,
    };
  });

const chains = [
  {
    links: links(17, 9, 23.4, 44, 40),
    rx: 17,
    ry: 9.4,
    width: 5.5,
    colors: ['#A9D0B2', '#F6E0A0', '#F2C4CE', '#CDBFE6'],
  },
  {
    links: links(20, 15.3, 19.9, 12, 17.4),
    rx: 14,
    ry: 7.7,
    width: 4.6,
    colors: ['#F2C4CE', '#BFD8E8', '#F6E0A0', '#A9D0B2'],
  },
];

// Each star's string runs from the big chain down to the star's top.
const stars = [
  { x: 70, from: 27.5, to: 85 },
  { x: 170, from: 43.3, to: 134 },
  { x: 290, from: 34.5, to: 103 },
  { x: 350, from: 18.7, to: 58 },
];
const starPath = 'M12 2L14.8 8.6L22 9.3L16.6 14L18.2 21L12 17.3L5.8 21L7.4 14L2 9.3L9.2 8.6Z';

// Decorative paper chains with stars, hung from the top of the nearest positioned ancestor.
export default function Garland() {
  return (
    <svg className="w-garland" viewBox="0 0 390 160" fill="none" aria-hidden="true">
      {chains.map(({ links, rx, ry, width, colors }) =>
        links.map(({ x, y, turn }, index) => (
          <ellipse
            key={`${String(rx)}-${String(index)}`}
            rx={rx}
            ry={ry}
            transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`}
            stroke={colors[index % colors.length]}
            strokeWidth={width}
          />
        )),
      )}
      {stars.map(({ x, from, to }, index) => (
        <g key={x} className="w-sway" style={{ animationDelay: `-${String(index * 2.3)}s` }}>
          <path
            d={`M${String(x)} ${String(from)}V${String(to)}`}
            stroke="#C99A3E"
            strokeWidth="1.2"
          />
          <g transform={`translate(${String(x - 9)} ${String(to - 3)}) scale(0.75)`}>
            <path
              className="w-twinkle"
              style={{ animationDelay: `-${String(index * 1.3)}s` }}
              d={starPath}
              fill="#C99A3E"
              stroke="#C99A3E"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </g>
        </g>
      ))}
    </svg>
  );
}
