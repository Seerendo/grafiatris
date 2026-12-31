import { create } from "zustand";
import type { PermissionKey } from "@/domain/permissions";

/**
 * What whoever is in holds in the centre that is in sight: it only says what is drawn. The server
 * looks at the centre of each thing by itself (server/clinic/door.ts).
 */
const useKeys = create<{ keys: readonly string[] }>(() => ({ keys: [] }));

export const setPermissions = (keys: readonly string[]): void => useKeys.setState({ keys });
export function usePermissions(): (key: PermissionKey) => boolean {
  const keys = useKeys((state) => state.keys);
  return (key) => keys.includes(key);
}
export const useCan = (key: PermissionKey): boolean => useKeys((state) => state.keys.includes(key));
