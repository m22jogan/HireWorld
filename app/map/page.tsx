import type { Metadata } from "next";
import HireWorld from "@/components/HireWorld";

export const metadata: Metadata = {
  title: "Map — HireWorld",
};

export default function MapPage() {
  return <HireWorld />;
}
