import type { MetadataRoute } from "next";

/**
 * 휴대폰 홈 화면에 추가할 때 쓰는 이름과 아이콘.
 * display는 "standalone"으로 둔다 — "browser"면 안드로이드 크롬이 "이 앱을 설치할 수 없습니다"로 막는다.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WOORI HIGH 고등부 통합사이트",
    short_name: "WOORI HIGH",
    description: "분당우리교회 서현고등부 학기·수련회 통합 사역 플랫폼",
    lang: "ko",
    id: "/",
    start_url: "/",
    display: "standalone",
    background_color: "#F4F8FA",
    theme_color: "#146C94",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
