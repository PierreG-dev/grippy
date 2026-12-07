// Fond étoilé de learn (StarField de la landing, équivalent léger de StarBackground) : une couche à motif répété
// qui défile en diagonale, en CSS seul (styles .starfield dans globals.css).
export function StarField() {
  return (
    <div className="starfield" aria-hidden="true">
      <div className="starfield-layer" />
    </div>
  );
}
