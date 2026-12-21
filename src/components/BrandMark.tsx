// Two overlapping speech bubbles, one in the Luganda colour and one in the Swahili colour:
// "mukwano" and "rafiki" are the same word, friend, in two languages.
export function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 32" className={className} aria-hidden="true" focusable="false">
      <path
        d="M3 13.5C3 8.8 6.8 5 11.5 5h4C20.2 5 24 8.8 24 13.5S20.2 22 15.5 22H10l-5 4.2v-6.5A8.4 8.4 0 0 1 3 13.5Z"
        fill="var(--color-luganda)"
      />
      {/* The paper-coloured outline keeps a visible gap where the bubbles overlap, in both themes */}
      <path
        d="M33 19c0-4.4-3.6-8-8-8h-3.5a8 8 0 0 0 0 16H27l4 3.4v-6.2A7.9 7.9 0 0 0 33 19Z"
        fill="var(--color-swahili)"
        stroke="var(--color-paper)"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
