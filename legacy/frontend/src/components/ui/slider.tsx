"use client";

import * as S from "@radix-ui/react-slider";
import { cn } from "@/lib/format";

export function Slider({
  value,
  onChange,
  min,
  max,
  step,
  className,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  className?: string;
  label: string;
}) {
  return (
    <S.Root
      className={cn("relative flex h-5 w-full touch-none select-none items-center", className)}
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={(v) => onChange(v[0])}
    >
      <S.Track className="relative h-1.5 grow rounded-full bg-mist">
        <S.Range className="absolute h-full rounded-full bg-emerald" />
      </S.Track>
      <S.Thumb
        aria-label={label}
        className="block size-5 rounded-full border-2 border-emerald bg-white shadow focus:outline-none focus:ring-4 focus:ring-emerald/20"
      />
    </S.Root>
  );
}
