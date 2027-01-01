import type { Viewport } from "next";
import PinchTapGuard from "./PinchTapGuard";
import styles from "./zoomLock.module.css";

// 수련회 신청서와 교사 참석확인서가 함께 쓰는 틀. 휴대폰의 확대·축소를 막는다.
// 아이폰 Safari는 이 값을 두 손가락 확대에 쓰지 않으므로 zoomLock.module.css와 함께 둔다.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RetreatApplyLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.zoomLock}><PinchTapGuard />{children}</div>;
}
