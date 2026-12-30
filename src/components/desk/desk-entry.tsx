"use client";

import dynamic from "next/dynamic";

/** The desk is all client state and charts, so it skips server rendering. */
export const DeskEntry = dynamic(
  () => import("@/components/desk/desk-app").then((module) => module.DeskApp),
  {
    ssr: false,
    loading: () => <p className="py-24 text-center text-muted-foreground">Opening the desk</p>,
  }
);
