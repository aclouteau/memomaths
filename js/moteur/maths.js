// Affichage des maths avec KaTeX : vraies fractions, puissances, racines.
// texte("Aire d'un disque de rayon $r$ ?") : texte français avec du LaTeX entre $…$
// formule("\\dfrac{a}{b}")                 : LaTeX pur (champs morceaux et intrus)
(function () {
  function echapper(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  // Espaces insécables du français : devant « : ; ! ? % € » et les guillemets, entre un nombre et son unité
  function typo(s) {
    return echapper(String(s).replace(/ (?=[:;!?»%€])/g, "\u00a0").replace(/« /g, "«\u00a0")
      .replace(/(\d) (?=(?:[kcdm]?m[²³]?|[kcm]?g|[cm]?L|h|min|s|km\/h|m\/s|ans?)(?![\wÀ-ÿ]))/g, "$1\u00a0"));
  }

  function formule(latex) {
    if (!window.katex) return '<span class="latex-brut">' + echapper(latex) + "</span>";
    // throwOnError: false : une formule mal écrite s'affiche en rouge au lieu de casser la page
    return katex.renderToString(String(latex), { throwOnError: false, strict: false });
  }

  // La ponctuation et un mot court (une unité : cm, km/h, €…) qui suivent une formule restent
  // sur la même ligne qu'elle : pas de « . » ni de « cm » seuls en début de ligne
  function texte(s) {
    const morceaux = String(s).split(/\$([^$]+)\$/);
    let html = "";
    for (let i = 0; i < morceaux.length; i++) {
      if (i % 2 === 0) { html += typo(morceaux[i]); continue; }
      const suite = (morceaux[i + 1] || "").match(/^(?: [a-zA-Zµ°€%²³/]{1,5}(?=[\s.,;:!?)]|$))?[.,;:!?)»]*/);
      const f = '<span class="formule" data-latex="' + echapper(morceaux[i]) + '">' + formule(morceaux[i]) + "</span>";
      if (!suite || !suite[0]) { html += f; continue; }
      html += '<span class="insecable">' + f + echapper(suite[0]) + "</span>";
      morceaux[i + 1] = morceaux[i + 1].slice(suite[0].length);
    }
    return html;
  }

  // Coupe un calcul à chaque « = » ou « ≈ » (hors accolades et parenthèses) : ["A = b", "= c", "= d"]
  function etapes(latex) {
    const parts = [];
    let prof = 0, debut = 0, relations = 0;
    for (let i = 0; i < latex.length; i++) {
      const c = latex[i];
      if (c === "\\" && latex.startsWith("\\approx", i) && prof === 0) { if (relations++) { parts.push(latex.slice(debut, i)); debut = i; } i += 6; continue; }
      if (c === "\\") { i++; continue; }
      if ("{([".includes(c)) prof++;
      else if ("})]".includes(c)) prof--;
      else if (c === "=" && prof === 0 && relations++) { parts.push(latex.slice(debut, i)); debut = i; }
    }
    parts.push(latex.slice(debut));
    return parts.map((p) => p.trim()).filter(Boolean);
  }

  // Un calcul plus large que son cadre (téléphone) est écrit avec une étape par ligne, au lieu de déborder.
  // À appeler quand le bloc est affiché (il faut pouvoir mesurer sa largeur).
  // reduire : réduit la taille du calcul au lieu de le couper (propositions d'un QCM, tableaux)
  function ajuster(bloc, reduire) {
    const style = getComputedStyle(bloc), place = bloc.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    if (place <= 0) return;
    bloc.querySelectorAll(".formule").forEach((f) => {
      const entier = f.closest(".insecable") || f;
      if (entier.getBoundingClientRect().width <= place + 1) return;
      // Un tableau ne se coupe pas : on le rétrécit pour qu'il tienne
      if (reduire || f.dataset.latex.includes("\\begin{")) { entier.style.fontSize = Math.max(0.55, (place - 2) / entier.getBoundingClientRect().width) + "em"; return; }
      const lignes = etapes(f.dataset.latex);
      const suite = entier === f ? "" : entier.textContent.slice(f.textContent.length); // ponctuation ou unité collée
      if (suite) { f.nextSibling.remove(); }
      entier.classList.remove("insecable");
      f.classList.add("en-etapes");
      f.innerHTML = lignes.map((l, i) => '<span class="etape' + (i ? " suite" : "") + '">' + formule(l) + (i === lignes.length - 1 ? echapper(suite) : "") + "</span>").join("");
    });
  }

  Savoirs.maths = { typo: typo, ajuster: ajuster, texte: texte, formule: formule, echapper: echapper };
})();
