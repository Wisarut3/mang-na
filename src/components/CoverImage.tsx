"use client";

import React, { useEffect, useState } from "react";

interface CoverImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
}

export function CoverImage({ src, alt, className = "" }: CoverImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [src]);

  if (!src || failedSrc === src) {
    return (
      <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
        No Cover
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={`h-full w-full object-cover ${className}`}
    />
  );
}
