import { createFileRoute } from "@tanstack/react-router";
import { WaitingRoom } from "@/components/clinic/WaitingRoom";

export const Route = createFileRoute("/sala")({ component: WaitingRoom });
