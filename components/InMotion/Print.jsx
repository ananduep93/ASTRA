// The same five vector letterforms anchor the poster, intro and end credits.
export function Wordmark() {
  return (
    <svg className="wordmark" viewBox="0 0 1000 274" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M0 271 43 3H163L207 271H130L125 223H81L76 271ZM86 171H120L103 46Z" />
      <path d="M306 96V70Q306 50 290 50T274 67Q274 81 298 96L338 121Q382 149 382 196Q382 274 292 274Q202 274 202 204V176H277V203Q277 224 293 224Q311 224 311 204Q311 190 293 178L246 148Q203 121 203 75Q203 0 292 0Q379 0 379 69V96Z" />
      <path d="M386 3H582V65H523V271H445V65H386Z" />
      <path
        fillRule="evenodd"
        d="M591 3H703Q782 3 782 69V88Q782 132 744 142Q782 149 782 195V246Q782 264 789 271H710Q705 266 705 247V193Q705 172 686 172H667V271H591ZM667 57V118H685Q705 118 705 99V76Q705 57 685 57Z"
      />
      <path fillRule="evenodd" d="M793 271 836 3H956L1000 271H923L918 223H874L869 271ZM879 171H913L896 46Z" />
    </svg>
  );
}
export function Arrow({ direction = 0 }) {
  return (
    <svg
      className="arrow"
      style={{ transform: "rotate(" + direction + "deg)" }}
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
    >
      <path d="M2 12h19m-9-9 9 9-9 9" />
    </svg>
  );
}
export function Spark() {
  return (
    <svg
      aria-hidden="true"
      className="spark"
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth="12"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <path key={i} d="M50 1v98" transform={"rotate(" + i * 30 + " 50 50)"} />
      ))}
    </svg>
  );
}
export function Year() {
  return (
    <svg
      viewBox="0 0 224 164"
      className="year"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="10"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M23 33 12 60M39 61C45 32 111 8 108 39C106 67 37 98 30 122Q65 104 115 100M120 36Q162 19 207 19Q174 50 133 121M133 71L183 60M20 148Q111 125 199 124L73 149" />
    </svg>
  );
}
export function Scratches() {
  return (
    <>
      <svg
        aria-hidden="true"
        className="marks"
        viewBox="0 0 190 166"
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M73 18Q103 76 151 145L19 66Q81 61 171 62Q109 89 40 153L75 14L84 50" />
      </svg>
      <svg
        aria-hidden="true"
        className="sweep"
        viewBox="0 0 850 300"
        fill="none"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
      >
        <path d="M56 177C-68 55 987 8 796 118C624 218 79 284 145 223Q165 206 228 193" />
      </svg>
    </>
  );
}
