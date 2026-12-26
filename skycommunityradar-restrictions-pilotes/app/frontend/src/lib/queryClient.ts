import { QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

// Exported so lib/session can wipe it at session boundaries — cached data outlives logout.
// Any 401 (expired/revoked session) re-checks /auth/me so the shell redirects to /login once.
export const queryClient: QueryClient = new QueryClient({
  // « refused » and « not found » will not change by asking again: the message shows at once
  defaultOptions: { queries: { retry: (n, e) => !(e instanceof ApiError && [401, 403, 404].includes(e.status)) && n < 3 } },
  queryCache: new QueryCache({
    onError: (err, query) => {
      if (err instanceof ApiError && err.status === 401 && query.queryKey[0] !== "me") {
        queryClient.invalidateQueries({ queryKey: ["me"] });
      }
    },
  }),
});
