import { useState } from "react";
import type { Me } from "@/domain/accounts";

/** The last one who was in, while nobody else comes in. */
export function useKeptMe(me: Me | null | undefined): Me | null {
  const [kept, setKept] = useState<Me | null>(null);
  if (me && !me.mustChange && me !== kept) setKept(me);
  else if (me?.mustChange && kept) setKept(null);
  return kept;
}
