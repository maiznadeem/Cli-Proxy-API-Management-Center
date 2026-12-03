import { useCallback, useEffect, useRef, useState } from 'react';
import { installedApi } from '@/services/api/installed';
import { useAuthStore } from '@/stores';
import { getErrorMessage } from '@/utils/helpers';
import type { InstalledHealth, InstalledPayload } from '@/types/installed';

export interface InstalledLoadError {
  /** 404 means the connected backend has no installed endpoint (an older proxy build). */
  unsupported: boolean;
  message: string;
}

/**
 * Loads the installed inventory when connected. `refresh` asks the backend to bypass its scan
 * cache. A response that arrives after the connection changed (or after a newer request started)
 * is dropped, so an old session's scan never shows under a new one.
 */
export function useInstalled() {
  const connectionStatus = useAuthStore((state) => state.connectionStatus);
  const apiBase = useAuthStore((state) => state.apiBase);
  const [payload, setPayload] = useState<InstalledPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<InstalledLoadError | null>(null);
  const requestRef = useRef(0);

  const load = useCallback(
    async (refresh: boolean) => {
      const requestId = ++requestRef.current;
      if (connectionStatus !== 'connected') {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (refresh) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await installedApi.get(refresh);
        if (requestId !== requestRef.current) return;
        setPayload(data);
        setError(null);
      } catch (err: unknown) {
        if (requestId !== requestRef.current) return;
        setError({
          unsupported: (err as { status?: number } | null)?.status === 404,
          message: getErrorMessage(err),
        });
      } finally {
        if (requestId === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [connectionStatus]
  );

  // A different server (or a lost connection) invalidates whatever was loaded.
  useEffect(() => {
    setPayload(null);
    setError(null);
    setLoading(true);
  }, [apiBase]);

  useEffect(() => {
    void load(false);
    return () => {
      requestRef.current += 1;
    };
  }, [load, apiBase]);

  const refresh = useCallback(() => load(true), [load]);

  /** Lays fresh health results over the loaded ones (the backend also keeps them for later GETs). */
  const mergeHealth = useCallback((health: Record<string, InstalledHealth>) => {
    setPayload((current) =>
      current ? { ...current, health: { ...current.health, ...health } } : current
    );
  }, []);

  return {
    mergeHealth,
    payload,
    loading,
    refreshing,
    error,
    refresh,
    connected: connectionStatus === 'connected',
  };
}
