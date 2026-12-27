import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { applyAdminView } from "./lib/admin-view";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, gcTime: 10 * 60_000, refetchOnWindowFocus: true, retry: 1 },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });

  if (typeof window !== "undefined") {
    applyAdminView(window.location.pathname);
    router.subscribe("onBeforeNavigate", ({ toLocation }) => {
      if (applyAdminView(toLocation.pathname)) void queryClient.invalidateQueries();
    });
  }

  return router;
};
