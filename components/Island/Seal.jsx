export default function Seal() {
  return (
    <svg
      aria-hidden="true"
      viewBox="-150 -150 300 300"
      className="doomSeal"
      fill="none"
      stroke="currentColor"
    >
      <circle r="123" fill="#02140ffc" strokeWidth="2" />
      <circle r="117" strokeDasharray="1 3" />
      <circle r="95" />
      <circle r="91" strokeWidth=".45" />
      <g className="sigils">
        {Array.from({ length: 24 }, (_, i) => (
          <path
            key={i}
            transform={"rotate(" + i * 15 + ")"}
            d={
              [
                "M-6 -101L0 -113L6 -101ZM0 -101V-107",
                "M-5 -112V-101L5 -112V-101",
                "M0 -113L6 -106L0 -100L-6 -106Z",
                "M-6 -107H6M0 -113V-100",
              ][i % 4]
            }
          />
        ))}
      </g>
      <g className="ward">
        {[0, 45, 90, 135].map((angle) => (
          <path
            key={angle}
            transform={"rotate(" + angle + ")"}
            d="M-12 -125L0 -146L12 -125L0 -131ZM-12 125L0 146L12 125L0 131Z"
            fill="#0a4133"
          />
        ))}
      </g>
      <path
        d="M0 -84L73 -42V42L0 84L-73 42V-42ZM0 84L73 -42H-73ZM0 -84L73 42H-73Z"
        opacity=".6"
      />
      <path
        fill="#09231d"
        strokeWidth="2"
        d="M0 -69L42 -40L53 22L0 64L-53 22L-42 -40ZM0 -48L33 -28L30 22L0 45L-30 22L-33 -28Z"
      />
      <path
        fill="currentColor"
        d="M-28 -20L-5 -9V-3L-25 -9ZM28 -20L5 -9V-3L25 -9ZM0 -14L6 10H-6Z"
      />
      <path
        d="M-16 24V15H16V24M-9 17V26M-3 17V29M3 17V29M9 17V26"
        strokeWidth="2"
      />
    </svg>
  );
}
