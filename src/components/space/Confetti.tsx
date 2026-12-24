const COLORS = ["#e8891c", "#1f5fd6", "#15a34a", "#f2c94c", "#dc2626"];

/** A short burst of paper confetti (CSS only, hidden if the phone asks for less motion). */
export function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            background: COLORS[i % COLORS.length],
            animationDelay: `${(i % 7) * 90}ms`,
            animationDuration: `${1700 + ((i * 53) % 900)}ms`,
          }}
        />
      ))}
    </div>
  );
}
