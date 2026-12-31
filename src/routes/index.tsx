import { createFileRoute } from "@tanstack/react-router";
import { Gate } from "@/components/access/Gate";

export const Route = createFileRoute("/")({ component: Gate });
