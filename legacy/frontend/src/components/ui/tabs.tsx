"use client";

import * as T from "@radix-ui/react-tabs";
import * as React from "react";
import { cn } from "@/lib/format";

export const Tabs = T.Root;
export const TabsContent = T.Content;

export function TabsList({ className, ...p }: T.TabsListProps) {
  return <T.List className={cn("inline-flex rounded-xl bg-mist p-1", className)} {...p} />;
}

export function TabsTrigger({ className, ...p }: T.TabsTriggerProps) {
  return (
    <T.Trigger
      className={cn(
        "inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium text-ink-muted transition data-[state=active]:bg-white data-[state=active]:text-ink data-[state=active]:shadow-sm [&_svg]:size-4 cursor-pointer",
        className,
      )}
      {...p}
    />
  );
}
