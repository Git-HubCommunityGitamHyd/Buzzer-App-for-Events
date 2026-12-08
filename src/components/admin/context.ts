import type { useConfirm } from "@/components/ui";
import type { EventDetails } from "@/lib/events";
import type { GameSnapshot } from "@/lib/types";
import type { Toast } from "./shared";

/** What every event tab receives from the event page. */
export type EventTabProps = {
  event: EventDetails;
  /** The live game snapshot, only when this event is the one that's open or live. */
  live: GameSnapshot | null;
  /** Live game version, used to refetch lists when anything changes. */
  version: number | undefined;
  reload: () => void;
  toast: Toast;
  confirm: ReturnType<typeof useConfirm>["ask"];
};
