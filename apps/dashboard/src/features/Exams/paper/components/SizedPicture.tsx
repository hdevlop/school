import { useState, type ReactNode } from 'react';

/**
 * A question's picture, as wide as it was given, less where it would be taller
 * than its page holds (a page on its side). Its shape is known once it loads;
 * the pages are then measured again.
 */
export function SizedPicture({ src, width, className, children }: { src: string; width: number; className?: string; children?: ReactNode }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const read = (image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth && image.naturalHeight) setRatio(Math.round((image.naturalWidth / image.naturalHeight) * 10_000) / 10_000);
  };
  return (
    <span className={className} style={{ width: ratio ? `min(${width}%, calc(var(--picture-h,250mm) * ${ratio}))` : `${width}%` }}>
      {/* A plain image: the print frame copies the paper's markup, which next/image would not survive. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={read} src={src} alt="" onLoad={(event) => read(event.currentTarget)} />
      {children}
    </span>
  );
}
