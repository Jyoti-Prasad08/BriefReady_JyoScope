"use client";

import React, { useCallback, useLayoutEffect, useRef } from "react";

type AutoSizeTextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  minHeightPx?: number;
};

export function AutoSizeTextarea({
  minHeightPx = 44,
  className = "",
  value,
  onChange,
  rows = 1,
  ...rest
}: AutoSizeTextareaProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(minHeightPx, el.scrollHeight)}px`;
  }, [minHeightPx]);

  useLayoutEffect(() => {
    resize();
  }, [value, resize]);

  return (
    <textarea
      {...rest}
      ref={ref}
      rows={rows}
      value={value}
      onChange={(e) => {
        onChange?.(e);
        resize();
      }}
      className={`resize-none overflow-hidden ${className}`}
    />
  );
}
