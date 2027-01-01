"use client";

import { useParams } from "next/navigation";
import { TrainingTermFrame, TrainingTermSkeleton } from "@/features/training/TrainingTermFrame";

export default function Loading() {
  const { semesterId, section } = useParams<{ semesterId: string; section: string }>();
  return <TrainingTermFrame semesterId={decodeURIComponent(semesterId)} section={section}><TrainingTermSkeleton /></TrainingTermFrame>;
}
