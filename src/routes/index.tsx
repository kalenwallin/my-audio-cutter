import { createFileRoute } from "@tanstack/react-router";
import Editor from "../Editor";
export const Route = createFileRoute("/")({ component: Editor });
