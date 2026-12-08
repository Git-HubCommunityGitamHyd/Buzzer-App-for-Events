import type { Metadata } from "next";
import { PlayApp } from "./PlayApp";

export const metadata: Metadata = { title: "Buzzer" };

export default function PlayPage() {
  return <PlayApp />;
}
