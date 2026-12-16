// Controles die in de browser draaien (gewone JavaScript: wordt als tekst naar de pagina gestuurd).
({
  /** Telefoon: wat een duim of oog niet haalt. */
  telefoon() {
    const vw = innerWidth, vh = innerHeight;
    const zichtbaar = (el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0.05 && r.bottom > 0 && r.top < vh;
    };
    const naam = (el) => (el.getAttribute('aria-label') || (el).innerText || el.className.toString()).replace(/\s+/g, ' ').trim().slice(0, 50);
    const lijst = [];
    if (document.documentElement.scrollWidth > vw + 2) lijst.push({ soort: 'breedte', wat: `Pagina is ${document.documentElement.scrollWidth}px breed op een scherm van ${vw}px` });
    for (const el of document.querySelectorAll('button, a, input, select, summary, [role=option], [role=tab], [role=radio]')) {
      if (!zichtbaar(el) || (el).disabled) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) lijst.push({ soort: 'klein', wat: `"${naam(el)}" is ${Math.round(r.width)} x ${Math.round(r.height)} px` });
      if (r.right > vw + 2 || r.left < -2) lijst.push({ soort: 'buiten', wat: `"${naam(el)}" valt buiten het scherm (links ${Math.round(r.left)}, rechts ${Math.round(r.right)})` });
    }
    // Kleine letters: tekstknopen met een lettergrootte onder 12 px
    const loop = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const klein = new Map();
    while (loop.nextNode()) {
      const n = loop.currentNode;
      const t = n.textContent?.trim() ?? '';
      const el = n.parentElement;
      if (t.length < 3 || !el || !zichtbaar(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 12) klein.set(`${t.slice(0, 40)}`, fs);
      // Tekst die wordt afgekapt
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible' && getComputedStyle(el).textOverflow === 'ellipsis') lijst.push({ soort: 'afgekapt', wat: `"${t.slice(0, 50)}" wordt afgekapt` });
    }
    for (const [t, fs] of [...klein].slice(0, 6)) lijst.push({ soort: 'letter', wat: `"${t}" staat in ${fs}px` });
    // De hoofdknop moet zonder scrollen in beeld staan
    for (const sel of ['.ga', '.speel', '.groot', '.verder-knop', '.einde2']) {
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        if (r.width && st.display !== 'none' && (r.bottom > vh + 2 || r.top < -2)) lijst.push({ soort: 'onder-de-vouw', wat: `Knop "${naam(el)}" staat buiten beeld (boven ${Math.round(r.top)}, scherm ${vh})` });
      }
    }
    return lijst;
  },
  /** Groot scherm: leesbaar vanaf de bank? */
  scherm() {
    const vh = innerHeight, vw = innerWidth;
    const lijst = [];
    const loop = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const klein = new Map();
    while (loop.nextNode()) {
      const n = loop.currentNode;
      const t = n.textContent?.trim() ?? '';
      const el = n.parentElement;
      if (t.length < 3 || !el) continue;
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (!r.width || st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) < 0.05) continue;
      // Effectieve grootte: transform meegerekend via de hoogte van de doos is te grof; neem font-size.
      const fs = parseFloat(st.fontSize);
      if (fs < 20) klein.set(t.slice(0, 40), fs);
      if (r.right > vw + 4 || r.bottom > vh + 4 || r.left < -4 || r.top < -4) lijst.push({ soort: 'scherm-buiten', wat: `"${t.slice(0, 40)}" valt buiten beeld` });
    }
    for (const [t, fs] of [...klein].slice(0, 8)) lijst.push({ soort: 'scherm-letter', wat: `"${t}" staat in ${fs}px op 1080p` });
    return lijst;
  },
})
