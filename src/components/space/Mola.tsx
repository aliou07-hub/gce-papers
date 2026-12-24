/** Mola, the Academy's cat. Pure SVG + CSS, so it costs nothing to download. */
export function Mola({
  mood = "happy",
  size = 96,
  className = "",
}: {
  mood?: "happy" | "cheer" | "sad";
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      aria-hidden="true"
      className={`mola mola-${mood} ${className}`}
    >
      <path className="mola-tail" d="M88 96c18 2 24-14 14-24" fill="none" stroke="#e8891c" strokeWidth="9" strokeLinecap="round" />
      <ellipse cx="60" cy="96" rx="30" ry="20" fill="#f3a03a" />
      <ellipse cx="60" cy="100" rx="17" ry="13" fill="#fff4e6" />
      <g className="mola-head">
        <path d="M27 42 30 12l24 16ZM93 42 90 12 66 28Z" fill="#e8891c" />
        <path d="m33 31 2-11 10 8ZM87 31l-2-11-10 8Z" fill="#ffd9b0" />
        <ellipse cx="60" cy="52" rx="37" ry="32" fill="#f3a03a" />
        <path d="M60 20v12M50 22l2 9M70 22l-2 9" stroke="#c46a0c" strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="60" cy="65" rx="19" ry="14" fill="#fff4e6" />
        {mood === "cheer" ? (
          <path d="M39 50q6-9 12 0M69 50q6-9 12 0" fill="none" stroke="#1c1712" strokeWidth="4" strokeLinecap="round" />
        ) : (
          <g className="mola-eyes" fill="#1c1712">
            <circle cx="45" cy="49" r="5.5" />
            <circle cx="75" cy="49" r="5.5" />
            <circle cx="47" cy="47" r="1.8" fill="#fff" />
            <circle cx="77" cy="47" r="1.8" fill="#fff" />
          </g>
        )}
        <path d="M56 59h8l-4 5Z" fill="#c46a0c" />
        <path
          d={mood === "sad" ? "M53 73q7-6 14 0" : "M60 64q-1 7-8 6M60 64q1 7 8 6"}
          fill="none"
          stroke="#1c1712"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path d="M22 58l14 3M22 68l14-2M98 58l-14 3M98 68l-14-2" stroke="#c46a0c" strokeWidth="2" strokeLinecap="round" />
      </g>
      {mood === "cheer" && (
        <path className="mola-paws" d="M32 90 20 72M88 90l12-18" stroke="#f3a03a" strokeWidth="10" strokeLinecap="round" />
      )}
    </svg>
  );
}
