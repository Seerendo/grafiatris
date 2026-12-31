import { createRouter } from "@tanstack/react-router";
import { AppError, NotFound } from "@/components/shell/Failure";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    defaultErrorComponent: AppError,
    defaultNotFoundComponent: NotFound,
  });
}
