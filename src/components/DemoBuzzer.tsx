"use client";
// Landing-page preview of the real buzzer: press it to hear each sound in turn.
import { useState } from "react";
import { BuzzerButton } from "./BuzzerButton";
import { playBuzzer, unlockAudio } from "@/lib/sounds";
import { BUZZER_SOUNDS } from "@/lib/types";

const PLAYABLE = BUZZER_SOUNDS.filter((s) => s.id !== "silent");

export function DemoBuzzer() {
  const [i, setI] = useState(0);
  const [pressed, setPressed] = useState(false);
  const sound = PLAYABLE[i % PLAYABLE.length];

  return (
    <div className="grid justify-items-center gap-6">
      <BuzzerButton
        look={pressed ? "pressed" : "ready"}
        label="Buzz"
        sublabel={`Sound: ${sound.label}`}
        size="min(68vw, 300px)"
        onBuzz={() => {
          unlockAudio();
          playBuzzer(sound.id);
          setPressed(true);
          setTimeout(() => {
            setPressed(false);
            setI((n) => n + 1);
          }, 260);
        }}
      />
      <p className="text-sm text-muted">Tap it. Each press plays the next sound.</p>
    </div>
  );
}
