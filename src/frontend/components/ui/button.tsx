import type { ButtonHTMLAttributes, ComponentProps } from "react";
import Link from "next/link";

export function Button({
  secondary = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { secondary?: boolean }) {
  return (
    <button
      className={`button ${secondary ? "button-secondary" : ""} ${className}`}
      {...props}
    />
  );
}
export function ButtonLink({
  secondary = false,
  className = "",
  ...props
}: ComponentProps<typeof Link> & { secondary?: boolean }) {
  return (
    <Link
      className={`button ${secondary ? "button-secondary" : ""} ${className}`}
      {...props}
    />
  );
}
