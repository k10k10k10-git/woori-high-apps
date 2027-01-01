import CenterSpinner from "@/components/CenterSpinner";

/** IguardClient가 잠금을 확인하는 동안 보이는 모습과 같다. */
export default function Loading() {
  return <div className="iguard-scope"><CenterSpinner /></div>;
}
