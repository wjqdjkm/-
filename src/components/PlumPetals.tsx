import { useMemo } from 'react';

interface PetalConfig {
  id: number;
  left: number;
  size: number;
  duration: number;
  delay: number;
  driftX: number;
  opacity: number;
  kind: 'single' | 'blossom';
  color: string;
  spin: number;
}

const PETAL_COLORS = ['#ff9eb5', '#ffb8c9', '#ff85a2', '#ffd2de', '#f9a8c0', '#fff0f3'];

export function PlumPetals() {
  const petals = useMemo<PetalConfig[]>(() => {
    const rand = (seed: number) => {
      const x = Math.sin(seed * 9301 + 49297) * 233280;
      return x - Math.floor(x);
    };

    return Array.from({ length: 28 }, (_, i) => ({
      id: i,
      left: rand(i + 1) * 108 - 4,
      size: 10 + rand(i + 31) * 14,
      duration: 8.5 + rand(i + 67) * 8.5,
      delay: -rand(i + 101) * 14,
      driftX: -90 + rand(i + 137) * 160,
      opacity: 0.55 + rand(i + 173) * 0.4,
      kind: i % 5 === 0 ? 'blossom' : 'single',
      color: PETAL_COLORS[i % PETAL_COLORS.length],
      spin: rand(i + 211) > 0.5 ? 1 : -1,
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-[5] select-none"
    >
      {petals.map((p) => (
        <span
          key={p.id}
          className="plum-petal absolute -top-8 will-change-transform"
          style={
            {
              left: `${p.left}%`,
              width: `${p.size}px`,
              height: `${p.size}px`,
              opacity: p.opacity,
              animationDuration: `${p.duration}s`,
              animationDelay: `${p.delay}s`,
              '--drift-x': `${p.driftX}px`,
              '--spin-dir': p.spin,
            } as React.CSSProperties
          }
        >
          {p.kind === 'blossom' ? (
            <svg viewBox="0 0 32 32" className="w-full h-full drop-shadow-[0_1px_2px_rgba(225,29,72,0.18)]">
              <g transform="translate(16 16)">
                {[0, 72, 144, 216, 288].map((deg) => (
                  <ellipse
                    key={deg}
                    cx="0"
                    cy="-7.5"
                    rx="4.6"
                    ry="5.8"
                    fill={p.color}
                    transform={`rotate(${deg})`}
                  />
                ))}
                <circle cx="0" cy="0" r="2.8" fill="#e11d48" opacity="0.72" />
                {[0, 60, 120, 180, 240, 300].map((deg) => (
                  <circle
                    key={deg}
                    cx="0"
                    cy="-4.2"
                    r="0.75"
                    fill="#fda4af"
                    transform={`rotate(${deg})`}
                  />
                ))}
              </g>
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="w-full h-full drop-shadow-[0_1px_1px_rgba(225,29,72,0.15)]">
              <path
                d="M12 2.5C7.6 5.2 4.8 9.6 5.5 14.3C6.1 18.2 8.7 20.8 12 21.5C15.3 20.8 17.9 18.2 18.5 14.3C19.2 9.6 16.4 5.2 12 2.5Z"
                fill={p.color}
              />
              <path
                d="M12 4.2C10.9 7.8 10.9 13.8 12 19.6"
                stroke="#be123c"
                strokeOpacity="0.22"
                strokeWidth="0.9"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          )}
        </span>
      ))}
    </div>
  );
}
