/**
 * Colorizes key Gridatro numeric tokens (Çip, Çarpan, ×Çarpan, Altın) inside
 * card & upgrade descriptions so players parse effects at a glance.
 */
export function formatRichEffectHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return escaped
    .replace(
      /(\+?×[\d.,]+\s*Çarpan)/g,
      '<span class="hl-xmult">$1</span>'
    )
    .replace(
      /(\+\d+\s*Çarpan)/g,
      '<span class="hl-mult">$1</span>'
    )
    .replace(
      /(\+\d+\s*Çip)/g,
      '<span class="hl-chips">$1</span>'
    )
    .replace(
      /(\+?\$[\d]+(?:\s*Altın)?)/g,
      '<span class="hl-gold">$1</span>'
    );
}
