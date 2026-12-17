import type { HTMLAttributes } from 'react';

const tiles = ['coral', 'yellow', 'teal', 'violet', 'pink', 'blue', 'green', 'orange', 'rose'];

export default function BrandMark({
  decorative = false,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { decorative?: boolean }) {
  return (
    <span
      {...props}
      className={`brand-mark${props.className ? ` ${props.className}` : ''}`}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'Kaleido'}
      aria-hidden={decorative || undefined}
    >
      {tiles.map((colour) => (
        <span key={colour} className={`brand-mark__tile brand-mark__tile--${colour}`} aria-hidden />
      ))}
    </span>
  );
}
