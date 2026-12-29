import { useCallback, useEffect, useState } from "react";
import { loadNewsFeed } from "../api/newsClient";
import type { NewsFeed } from "../api/newsTypes";

export function useNewsFeed(includeRoutine = false) {
  const [feed, setFeed] = useState<NewsFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const retry = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadNewsFeed(includeRoutine)
      .then((next) => {
        if (!active) return;
        setFeed(next);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load news.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tick, includeRoutine]);

  return { feed, loading, error, retry };
}
