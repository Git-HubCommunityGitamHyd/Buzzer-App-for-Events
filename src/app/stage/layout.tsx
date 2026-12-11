import type { Metadata } from "next";

export const metadata: Metadata = { title: "Stage" };

export default function StageLayout({ children }: LayoutProps<"/stage">) {
  return children;
}
