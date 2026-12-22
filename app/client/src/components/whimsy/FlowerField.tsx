import { rnd } from '../../season';

const petals = ['#F6E0A0', '#CDBFE6', '#FFFFFF', '#BFD8E8', '#F2C4CE'];
const columns = 9;
const rows = 5;

// A loose grid of flowers, shaken a little so it reads as a meadow; the same on every render.
const flowers = Array.from({ length: columns * rows }, (_, index) => ({
  index,
  x: (index % columns) * 47 + (rnd(index, 1) - 0.5) * 18,
  y: Math.floor(index / columns) * 46 + (rnd(index, 2) - 0.5) * 14,
  turn: rnd(index, 3) * 70,
  scale: 0.6 + rnd(index, 4) * 0.35,
  petal: petals[(index * 3 + Math.floor(index / columns)) % petals.length] ?? '#FFFFFF',
})).filter(({ index }) => rnd(index, 6) > 0.12);

const at = (...values: number[]) => values.map((value) => value.toFixed(1)).join(' ');

// Decorative; `className` gives it a top and a height. Its edges fade out.
export default function FlowerField({ className }: { className?: string }) {
  return (
    <div className={className ? `w-flowers ${className}` : 'w-flowers'} aria-hidden="true">
      <svg viewBox="0 0 390 200" preserveAspectRatio="xMidYMid slice">
        {flowers.map(({ index, x, y, turn, scale, petal }) => (
          <g key={index}>
            <g transform={`translate(${at(x, y)}) rotate(${at(turn)}) scale(${scale.toFixed(2)})`}>
              <ellipse cx="-13" cy="9" rx="7" ry="3" transform="rotate(-25 -13 9)" fill="#8FB291" />
              <ellipse cx="13" cy="9" rx="7" ry="3" transform="rotate(25 13 9)" fill="#8FB291" />
              {[0, 72, 144, 216, 288].map((angle) => (
                <circle
                  key={angle}
                  cy="-7"
                  r="5.2"
                  transform={`rotate(${String(angle)})`}
                  fill={petal}
                />
              ))}
              <circle r="3.2" fill={petal === '#F6E0A0' ? '#F4BC98' : '#F6E0A0'} />
            </g>
            {index % 4 === 0 && (
              <circle cx={x + 18} cy={y + 6} r="2.1" fill="#C99A3E" opacity=".7" />
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
