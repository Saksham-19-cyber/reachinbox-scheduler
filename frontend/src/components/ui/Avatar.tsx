/* eslint-disable @next/next/no-img-element */
import clsx from "clsx";
import { initials } from "@/lib/format";

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}

export function Avatar({ name, src, size = 32, className }: AvatarProps) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        style={style}
        className={clsx("shrink-0 rounded-full object-cover", className)}
      />
    );
  }
  return (
    <span
      style={style}
      className={clsx("inline-flex shrink-0 items-center justify-center rounded-full bg-brand-500 font-semibold text-white", className)}
    >
      {initials(name)}
    </span>
  );
}
