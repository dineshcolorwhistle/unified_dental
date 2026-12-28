import { useEffect, useRef } from 'react';
import type { Socket } from 'socket.io-client';

export interface UseRealtimeSyncOptions {
  socket: Socket | null;
  events: string[];
  onSync: (payload?: any, eventName?: string) => void | Promise<void>;
  shouldHandle?: (payload: any, eventName: string) => boolean;
  debounceMs?: number;
  enabled?: boolean;
  syncOnReconnect?: boolean;
  syncOnVisibility?: boolean;
}

/**
 * Subscribes to Socket.IO events with eventId deduplication, micro-debounced
 * coalescing, single-flight queuing (no dropped updates during active fetches),
 * and automatic catch-up sync upon reconnect or tab visibility restoration.
 */
export function useRealtimeSync({
  socket,
  events,
  onSync,
  shouldHandle,
  debounceMs = 120,
  enabled = true,
  syncOnReconnect = true,
  syncOnVisibility = true,
}: UseRealtimeSyncOptions) {
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  const shouldHandleRef = useRef(shouldHandle);
  shouldHandleRef.current = shouldHandle;

  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const latestPayloadRef = useRef<{ payload?: any; eventName?: string }>({});
  const wasDisconnectedRef = useRef(false);
  const eventsKey = events.join('|');

  useEffect(() => {
    if (!enabled) return;

    const runSync = async () => {
      if (inFlightRef.current) {
        queuedRef.current = true;
        return;
      }

      inFlightRef.current = true;
      const { payload, eventName } = latestPayloadRef.current;
      try {
        await onSyncRef.current(payload, eventName);
      } finally {
        inFlightRef.current = false;
        if (queuedRef.current) {
          queuedRef.current = false;
          void runSync();
        }
      }
    };

    const scheduleSync = (payload?: any, eventName?: string) => {
      latestPayloadRef.current = { payload, eventName };
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void runSync();
      }, debounceMs);
    };

    const cleanups: Array<() => void> = [];

    if (socket) {
      const eventHandlers = events.map((eventName) => {
        const handler = (payload: any) => {
          const eventId = payload?.eventId;
          if (eventId && typeof eventId === 'string') {
            if (seenEventIdsRef.current.has(eventId)) {
              return;
            }
            seenEventIdsRef.current.add(eventId);
            if (seenEventIdsRef.current.size > 200) {
              const firstKey = seenEventIdsRef.current.values().next().value;
              if (firstKey) seenEventIdsRef.current.delete(firstKey);
            }
          }

          if (shouldHandleRef.current && !shouldHandleRef.current(payload, eventName)) {
            return;
          }

          scheduleSync(payload, eventName);
        };
        socket.on(eventName, handler);
        return () => socket.off(eventName, handler);
      });
      cleanups.push(...eventHandlers);

      if (syncOnReconnect) {
        const handleDisconnect = () => {
          wasDisconnectedRef.current = true;
        };
        const handleConnect = () => {
          if (wasDisconnectedRef.current) {
            wasDisconnectedRef.current = false;
            scheduleSync(undefined, 'socket:reconnect');
          }
        };
        socket.on('disconnect', handleDisconnect);
        socket.on('connect', handleConnect);
        cleanups.push(() => {
          socket.off('disconnect', handleDisconnect);
          socket.off('connect', handleConnect);
        });
      }
    }

    if (syncOnVisibility && typeof document !== 'undefined') {
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          scheduleSync(undefined, 'visibility:visible');
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      cleanups.push(() => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      });
    }

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      cleanups.forEach((fn) => fn());
    };
  }, [socket, eventsKey, debounceMs, enabled, syncOnReconnect, syncOnVisibility]);
}
