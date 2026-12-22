import React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:pointer-events-none disabled:opacity-50 h-10 px-4 py-2",
  {
    variants: {
      variant: {
        default: "bg-teal-700 text-white hover:bg-teal-800 shadow-sm",
        outline:
          "border bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800",
        ghost: "hover:bg-slate-100 dark:hover:bg-slate-800",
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
const field =
  "flex h-10 w-full rounded-lg border bg-white dark:bg-slate-950 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500";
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
        "rounded-xl border bg-white dark:bg-slate-900 shadow-sm p-5 overflow-auto",
        className,
      )}
      {...p}
    />
  );
}
