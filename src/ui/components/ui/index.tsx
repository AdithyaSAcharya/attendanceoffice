import React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
const buttonVariants = cva(
  "ui-button inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none h-9 px-3 py-2",
  {
    variants: {
      variant: {
        default: "ui-button-primary",
        outline: "ui-button-outline",
        ghost: "ui-button-ghost",
      },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  asChild,
  variant,
  className,
  ...props
}: React.ComponentProps<"button"> & {
  asChild?: boolean;
  variant?: "outline" | "ghost" | "default";
}) {
  const C = asChild ? Slot : "button";
  return (
    <C className={twMerge(buttonVariants({ variant }), className)} {...props} />
  );
}
const field = "ui-field flex h-9 w-full rounded-md border px-3 py-2 text-sm";
export function Input({ className, ...p }: React.ComponentProps<"input">) {
  return <input className={twMerge(field, className)} {...p} />;
}
export function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return <select className={twMerge(field, "w-auto", className)} {...props} />;
}
export function Card({ className, ...p }: React.ComponentProps<"div">) {
  return (
    <div
      className={twMerge(
        "ui-card rounded-xl border p-5 overflow-auto",
        className,
      )}
      {...p}
    />
  );
}
