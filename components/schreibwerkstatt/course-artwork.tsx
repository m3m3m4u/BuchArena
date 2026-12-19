import type { Artwork } from "@/lib/schreibwerkstatt/domain/catalog";

export function CourseArtwork({ variant, label, glyphs, card = false }: {
  variant: Artwork; label?: string; glyphs: { typeGlyph: string; codeGlyph: string }; card?: boolean;
}) {
  return (
    <div className={`course-artwork artwork-${variant}`}>
      <svg viewBox={card && variant === "grid" ? "30 23 334 187.875" : "0 0 400 260"} preserveAspectRatio={card ? "xMidYMid slice" : undefined} aria-hidden="true" className="artwork-drawing">
        {variant === "type" && <><path d="M30 34h340M30 188h340" className="art-line" /><text x="34" y="177" className="art-serif">{glyphs.typeGlyph}</text><circle cx="338" cy="155" r="19" className="art-accent-fill" /></>}
        {variant === "grid" && <>{[0, 1, 2, 3].map((row) => [0, 1, 2, 3, 4, 5].map((column) => <rect key={`${row}-${column}`} x={30 + column * 57} y={23 + row * 43} width="49" height="35" className={row === 1 && column === 3 ? "art-accent-fill" : "art-grid-cell"} />))}<path d="M30 202h334" className="art-line" /></>}
        {variant === "lens" && <><path d="M200 0v213M0 108h400" className="art-line" /><circle cx="200" cy="108" r="88" className="art-outline" /><circle cx="200" cy="108" r="62" className="art-outline" /><circle cx="200" cy="108" r="34" className="art-accent-fill" /><path d="m121 42 159 132M120 174 280 42" className="art-line" /></>}
        {variant === "code" && <><path d="M30 31h340v162H30V31ZM30 57h340" className="art-outline" /><circle cx="44" cy="44" r="3" className="art-current-fill" /><circle cx="56" cy="44" r="3" className="art-current-fill" /><circle cx="68" cy="44" r="3" className="art-current-fill" /><text x="76" y="155" className="art-code">{glyphs.codeGlyph}</text></>}
        {variant === "notes" && <><path d="M95 14h182v184H95V14Z" className="art-note-back" /><path d="M119 34h182v180H119V34Z" className="art-note" /><path d="M141 69h112M141 89h136M141 109h101M141 150h136M141 170h83" className="art-outline" /><circle cx="276" cy="194" r="23" className="art-accent-fill" /></>}
        {variant === "speak" && <><path d="M49 35h240v112H154l-48 38v-38H49V35Z" className="art-outline" /><path d="M190 94h160v104h-51l-33 27v-27h-76V94Z" className="art-speech" /><path d="M78 66h164M78 90h122M78 114h51M214 125h109M214 149h83M214 173h56" className="art-outline" /></>}
      </svg>
      {label && <span className="artwork-label">{label}</span>}
    </div>
  );
}
