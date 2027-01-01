import { injuryNumber, spotOf, type Injury, type Side } from "@/domain/clinic-urgent";

/** A body of our own drawing, 100 by 220: the same from the front and from behind. */
const BODY = [
  "M50 3c-8 0-11 6-11 13s5 14 11 14 11-7 11-14S58 3 50 3Z",
  "M45 29h10v9H45z",
  "M35 38h30c7 0 10 4 10 10l-7 8-1 30 2 22H31l2-22-1-30-7-8c0-6 3-10 10-10Z",
  "M25 48c-4 2-5 8-6 16l-5 36c-1 3-4 8-4 11 0 4 6 5 7 1l4-11 8-35 3-10Z",
  "M75 48c4 2 5 8 6 16l5 36c1 3 4 8 4 11 0 4-6 5-7 1l-4-11-8-35-3-10Z",
  "M31 108h18l-2 44-2 48c0 4 1 8 0 11-1 4-13 4-13 1 0-4 4-8 4-12l-3-46Z",
  "M69 108H51l2 44 2 48c0 4-1 8 0 11 1 4 13 4 13 1 0-4-4-8-4-12l3-46Z",
];

/** Where the injuries are, each with its number: those of one place, side by side. */
export function BodyMap({
  side,
  injuries,
  name,
}: {
  side: Side;
  injuries: readonly Pick<Injury, "kind" | "area" | "side">[];
  name: string;
}) {
  const there = new Map<string, number[]>();
  for (const one of injuries)
    if (one.side === side)
      there.set(one.area, [...new Set([...(there.get(one.area) ?? []), injuryNumber(one.kind)])]);
  return (
    <svg viewBox="-6 0 112 220" role="img" aria-label={name} className="body-map">
      {BODY.map((path) => (
        <path key={path} d={path} fill="none" stroke="currentColor" strokeWidth="0.8" />
      ))}
      {[...there].map(([area, numbers]) => {
        const { x, y } = spotOf(area as Injury["area"], side);
        const text = numbers.join(",");
        const half = Math.max(4.5, text.length * 2 + 1.5);
        return (
          <g key={area} data-area={area}>
            <rect
              x={x - half}
              y={y - 4.5}
              width={half * 2}
              height="9"
              rx="4.5"
              fill="#b00020"
              stroke="#fff"
              strokeWidth="0.5"
            />
            <text
              x={x}
              y={y + 2.3}
              textAnchor="middle"
              fontSize="6.5"
              fontWeight="bold"
              fill="#fff"
            >
              {text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
