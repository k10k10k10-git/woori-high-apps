"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { applyTypeScale } from "@/lib/typeScale";

/** 화면을 옮길 때 경로에 맞는 글자 위계를 켜고 끈다. 첫 화면은 layout의 인라인 스크립트가 맡는다. */
export default function TypeScaleSync() {
  const pathname = usePathname();
  useLayoutEffect(() => applyTypeScale(document.documentElement, pathname), [pathname]);
  return null;
}
