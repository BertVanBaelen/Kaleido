import type { ImgHTMLAttributes } from 'react';

export default function BrandMark({
  decorative = false,
  className,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & { decorative?: boolean }) {
  return (
    <img
      {...props}
      src="/icon.svg"
      className={`brand-mark${className ? ` ${className}` : ''}`}
      alt={decorative ? '' : 'Kaleido'}
    />
  );
}
