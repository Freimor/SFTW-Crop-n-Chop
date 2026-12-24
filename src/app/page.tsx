import { NestApp } from "@/components/nest-app";
import { QueueGate } from "@/components/queue-gate";

export default function Page() {
  return (
    <QueueGate>
      <NestApp />
    </QueueGate>
  );
}
