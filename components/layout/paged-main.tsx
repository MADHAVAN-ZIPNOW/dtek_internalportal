"use client";
import * as React from "react";

/**
 * The page body. Screens scroll normally: the earlier "row of window-height pages" layout split a screen so that its first page could be nearly empty
 * (for example Attendance, where the content card did not fit beside the title). The name is kept so the shell does not change.
 */
export function PagedMain({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="mx-auto w-full max-w-[1400px] px-4 pb-28 pt-5 sm:px-6 sm:pb-16 sm:pt-6 lg:px-8 [&>*+*]:mt-0">
      {children}
    </main>
  );
}
