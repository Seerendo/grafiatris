import { useEffect, useRef, useState } from "react";
import type { Patient, PatientOrder } from "@/domain/clinic";
import { clinicPatients } from "@/server/clinic.functions";

/**
 * The patients that match, or all of them when nothing is written; a page at a time. While they are
 * `late` they are those of what was asked before, and nothing is to be done with them.
 */
export function usePatients(
  orgId: string,
  {
    query,
    order,
    page,
    people,
  }: {
    query: string;
    order?: PatientOrder;
    page?: number;
    /** Everybody, and not only the patients. */
    people?: boolean;
  },
  seen: number,
) {
  const [found, setFound] = useState<{
    patients: Patient[];
    more: boolean;
    /** What they were asked for with. */
    of: string;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const turn = useRef(0);
  const asked = useRef(query);
  const asking = JSON.stringify([orgId, query, order, page, people]);
  useEffect(() => {
    const mine = ++turn.current;
    // While somebody writes, only the last one is asked for.
    const written = asked.current !== query;
    asked.current = query;
    const wait = setTimeout(
      () =>
        void clinicPatients({ data: { orgId, query, order, page, people } })
          .catch(() => null)
          .then((answer) => {
            if (mine !== turn.current) return;
            setFailed(!answer?.ok);
            if (answer?.ok) setFound({ ...answer, of: asking });
          }),
      written && query ? 300 : 0,
    );
    return () => clearTimeout(wait);
  }, [orgId, query, order, page, people, asking, seen, again]);
  return {
    found,
    late: found !== null && found.of !== asking,
    failed,
    retry: () => setAgain((count) => count + 1),
  };
}
