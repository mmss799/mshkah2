// Progress ring — SVG circular indicator per 01-design-system.md:
// 40x40px, r=17, stroke-width=3, circumference ~106.8,
// stroke-dashoffset = circumference * (1 - pct/100), rotated -90deg (CSS).

const R = 17;
const CIRC = 2 * Math.PI * R; // ~106.8

export function progressRingMarkup(pct = 0) {
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = CIRC * (1 - clamped / 100);
  return `
    <svg class="progress-ring" width="40" height="40" viewBox="0 0 40 40">
      <circle class="track" cx="20" cy="20" r="${R}"></circle>
      <circle class="fill" cx="20" cy="20" r="${R}"
        stroke-dasharray="${CIRC.toFixed(2)}"
        stroke-dashoffset="${offset.toFixed(2)}"></circle>
    </svg>
  `;
}
