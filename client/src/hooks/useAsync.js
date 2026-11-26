import { useCallback, useEffect, useState } from "react";
export function useAsync(fn, dependencies = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const run = useCallback(async (...args) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fn(...args);
      setState({ data, loading: false, error: null });
      return data;
    } catch (error) {
      setState({ data: null, loading: false, error });
      throw error;
    }
  }, dependencies);
  useEffect(() => {
    run().catch(() => {});
  }, [run]);
  return { ...state, run };
}
