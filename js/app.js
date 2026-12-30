// Les écrans de MémoMaths : prénom, accueil, séance de 10 cartes, fin de séance, « Mon bilan », menu.
(function () {
  const m = Savoirs.maths;
  const profils = Savoirs.profils;
  const ecran = document.getElementById("ecran");
  const barreSeance = document.getElementById("barre-seance");
  const menu = document.getElementById("menu");

  const NB_CARTES = 10;
  const PART_ANCIENS = 0.3;    // case « Révisions des années précédentes » : part d'une séance prise dans les années précédentes
  const ANNEES = ["6e", "5e", "4e", "3e"];
  const COMPETENCES = ["completer", "reconstituer", "appliquer", "outil", "rappel"];
  const TYPES = { formule: "Formule", propriete: "Propriété", definition: "Définition", regle: "Règle", technique: "Entraînement" };
  const BRAVO = ["Bravo !", "Exact !", "C'est ça !", "Bien vu !", "Parfait !"];
  const CLE_NIVEAU = "savoirs.niveau";

  let joueur = profils.actif();
  let niveau = null;   // données du niveau chargé
  let entree = null;   // son entrée dans le catalogue (themes)
  let progression = null;
  let seance = null;
  let casesOuvertes = false; // la liste des chapitres à cocher est-elle dépliée ?
  let lien = lireLien();

  // ---------- Petits outils ----------

  function hasard(liste) { return liste[Math.floor(Math.random() * liste.length)]; }
  function pluriel(n, mot, motPluriel) { return n + " " + (n > 1 ? (motPluriel || mot + "s") : mot); }
  function lireLocal(cle) { try { return localStorage.getItem(cle); } catch (e) { return null; } }
  function ecrireLocal(cle, v) { try { localStorage.setItem(cle, v); } catch (e) { /* stockage refusé */ } }

  // Les écrans autres que l'accueil ajoutent une étape dans l'historique :
  // le bouton « retour » du téléphone ramène alors à l'accueil au lieu de quitter le site.
  function afficher(html, classe) {
    const racine = classe === "ecran-accueil" || (classe === "ecran-prenom" && !joueur);
    if (!racine && !(history.state && history.state.memo)) history.pushState({ memo: 1 }, "");
    ecran.className = classe || "";
    ecran.innerHTML = html;
    ecran.scrollTop = 0;
    window.scrollTo(0, 0);
  }

  function surClic(selecteur, action) {
    const el = ecran.querySelector(selecteur);
    if (el) el.addEventListener("click", action);
  }

  // Lien de l'enseignant (…/#niveau=4e&jusqua=pyth, …/#niveau=3e&reviser=thal pour réviser un chapitre,
  // ou …/#niveau=4e&revision=commun&jusqua=transl et …/#niveau=3e&revision=brevet pour une révision générale) :
  // la partie après # reste sur l'appareil
  function lireLien() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (!p.get("niveau") && !p.get("jusqua") && !p.get("reviser") && !p.get("revision")) return null;
    history.replaceState(history.state, "", location.pathname + location.search);
    return { niveau: p.get("niveau"), jusqua: p.get("jusqua"), reviser: p.get("reviser"),
      revision: p.get("revision"), chapitres: p.get("chapitres") };
  }

  // Après le chargement : lancer la révision demandée par le lien, sinon l'accueil
  function apresLien() {
    if (lien && lien.revision && joueur) {
      const options = { type: lien.revision === "brevet" ? "brevet" : "commun", jusqua: lien.jusqua, chapitres: (lien.chapitres || "").split(",").filter(Boolean) };
      lien = null;
      toutReviser(options);
      return;
    }
    if (lien && lien.reviser && joueur && chapitre(lien.reviser)) {
      const id = lien.reviser;
      lien.reviser = null;
      reviser(id);
      return;
    }
    accueil();
  }

  // ---------- Niveau, chapitres, déblocage ----------

  function reglages() { return profils.reglages(joueur, niveau.id) || {}; }
  function changerReglages(changement) { profils.enregistrerReglages(joueur, niveau.id, Object.assign(reglages(), changement)); }

  // Un chapitre renommé ou fusionné (catalogue.js, « renommes ») est retrouvé sous son nouvel id :
  // le chapitre choisi par l'élève ou donné par un ancien lien reste valable
  function chapitre(id) {
    const nouveau = ((entree && entree.renommes) || {})[id];
    return niveau.chapitres.find((c) => c.id === id) || (nouveau ? niveau.chapitres.find((c) => c.id === nouveau) : undefined);
  }
  // Couleur du thème : elle est donnée par le catalogue du niveau d'où vient le chapitre
  function theme(idChap) {
    const c = chapitre(idChap);
    const origine = c && Savoirs.catalogue.find((e) => e.id === c.origine);
    return (c && origine && (origine.themes || {})[c.idTheme]) || "nombres";
  }
  function anterieur(chap) { return ANNEES.indexOf(chap.annee) < ANNEES.indexOf(niveau.niveau); }
  // Chapitres de l'année dans l'ordre de la progression (sans un chapitre 0 de l'année, comme « Périmètre, aire
  // et volume » en 3e : toujours jouable, il n'est pas une étape de la progression)
  function chapitresAnnee() {
    return niveau.chapitres.filter((c) => !anterieur(c) && c.ordre > 0).sort((a, b) => a.ordre - b.ordre);
  }
  // Années révisées en plus de celle-ci (« 5e et 4e » en 3e), d'après les chapitres de révision
  function anneesRevisees() {
    return [...new Set(niveau.chapitres.filter((c) => c.revision).map((c) => c.origine))].sort((a, b) => ANNEES.indexOf(a) - ANNEES.indexOf(b));
  }

  // Chapitre atteint : le plus avancé parmi celui du lien (ou d'un ancien réglage), les chapitres cochés et le
  // chapitre seul. Il sert à « Mon bilan », aux rappels retardés et aux chapitres cochés au départ.
  function chapitreChoisi() {
    const r = reglages();
    let c = chapitre(r.jusqua) || chapitre(r.lien) || chapitresAnnee()[0];
    for (const id of String(r.coches || "").split(",").concat(r.seul || [])) {
      const x = chapitre(id);
      if (x && !anterieur(x) && (!c || x.ordre > c.ordre)) c = x;
    }
    if (c && !c.ordre) c = chapitresAnnee()[0];
    if (!c || prepare(c)) return c;
    // Chapitre pas encore préparé (ancien réglage, lien) : on s'arrête au dernier chapitre prêt avant lui
    return chapitresAnnee().filter((x) => prepare(x) && x.ordre <= c.ordre).pop() || chapitresAnnee()[0];
  }

  // Un chapitre est prêt quand ses savoirs et ses exercices ont été préparés (il a des techniques) ;
  // les autres sont grisés dans le menu des chapitres, en attendant
  function prepare(c) {
    return !c.ordre || (niveau.techniques || []).some((t) => t.chap === c.id);
  }

  // Les chapitres pas encore préparés (de l'année ou des révisions) ne sont jamais tirés
  // Un rappel retardé (« apres », voir catalogue.js) attend que l'élève ait atteint le chapitre de l'année correspondant
  // limite : dernier chapitre à prendre en compte (par défaut, celui où en est l'élève)
  function debloque(chap, limite) {
    const ordre = (limite || chapitreChoisi()).ordre;
    if (!prepare(chap)) return false;
    if (chap.apres) { const c = chapitre(chap.apres); return !!c && c.ordre <= ordre; }
    return anterieur(chap) || chap.ordre <= ordre;
  }
  function savoirsJouables() { return niveau.savoirs.filter((s) => debloque(chapitre(s.chap))); }

  // Mélange des années : en 3e, on joue aussi les savoirs de 4e et de 5e (en 4e, ceux de 5e), comme des
  // chapitres de révision toujours débloqués. Un savoir présent dans plusieurs années (même id) n'est gardé
  // qu'une fois, dans sa version la plus récente ; sa progression est commune (voir progression.js).
  // Les chapitres de révision prennent l'id « 4e:pyth » pour ne pas se confondre avec ceux de l'année.
  function combiner(id) {
    const base = Savoirs.niveaux[id];
    const avant = Savoirs.catalogue
      .filter((e) => ANNEES.indexOf(e.id) < ANNEES.indexOf(base.niveau) && Savoirs.niveaux[e.id])
      .sort((a, b) => ANNEES.indexOf(b.id) - ANNEES.indexOf(a.id)); // la plus récente d'abord
    const ids = new Set(base.savoirs.map((s) => s.id));
    const enonces = new Set(base.outils.map((o) => o.enonce));
    // Regroupement (catalogue.js) : savoirs et techniques des années précédentes rattachés à un chapitre de l'année
    // (un regroupement, ou une liste de regroupements : un par chapitre d'accueil)
    const r = (Savoirs.catalogue.find((e) => e.id === id) || {}).regroupe;
    const groupes = r ? [].concat(r) : [];
    const accueil = (cle, idNiveau, sid) => { const g = groupes.find((x) => ((idNiveau ? (x[cle] || {})[idNiveau] : x[cle]) || []).indexOf(sid) >= 0); return g ? g.chap : null; };
    const doublon = (idNiveau, sid) => !!accueil("doublons", idNiveau, sid);
    // Techniques d'entraînement : la clé « t-4e-prod-deux » sert à la progression (même clé dans tous les niveaux)
    const techniquesDe = (idNiveau, pre) => (Savoirs.techniques[idNiveau] || []).map((t) => {
      const cle = "t-" + idNiveau + "-" + t.id;
      return Object.assign({}, t, { chap: accueil("techniques", null, cle) || pre + t.chap, cle: cle });
    });
    const n = {
      id: base.id, titre: base.titre, niveau: base.niveau,
      chapitres: base.chapitres.map((c) => Object.assign({}, c, { origine: base.id, idTheme: c.id })),
      savoirs: base.savoirs.slice(), outils: base.outils.slice(), techniques: techniquesDe(base.id, "")
    };
    for (const e of avant) {
      const d = Savoirs.niveaux[e.id], pre = e.id + ":";
      const rappels = (Savoirs.catalogue.find((x) => x.id === id) || {}).rappelsApres || {};
      for (const c of d.chapitres) n.chapitres.push({ id: pre + c.id, titre: c.titre, ordre: c.ordre, annee: e.id, origine: e.id, idTheme: c.id, revision: true, apres: rappels[c.id] });
      for (const s of d.savoirs) if (!ids.has(s.id) && !doublon(e.id, s.id)) {
        ids.add(s.id); n.savoirs.push(Object.assign({}, s, { chap: accueil("savoirs", e.id, s.id) || pre + s.chap }));
      }
      for (const o of d.outils) if (!enonces.has(o.enonce)) { enonces.add(o.enonce); n.outils.push(Object.assign({}, o, { id: pre + o.id, chap: pre + o.chap })); }
      n.techniques = n.techniques.concat(techniquesDe(e.id, pre));
    }
    // Chapitre de révision vidé par le regroupement : on ne le montre plus
    if (r) n.chapitres = n.chapitres.filter((c) => !c.revision ||
      n.savoirs.some((s) => s.chap === c.id) || n.techniques.some((t) => t.chap === c.id));
    // « Quel outil ? » : un outil dont la bonne réponse a été écartée (doublon) ne peut plus être joué
    if (r) n.outils = n.outils.filter((o) => ids.has(o.bon));
    return n;
  }

  function chargerNiveau(id) {
    entree = Savoirs.catalogue.find((n) => n.id === id) || Savoirs.catalogue[0];
    const aCharger = Savoirs.catalogue.filter((e) => ANNEES.indexOf(e.id) <= ANNEES.indexOf(entree.id));
    return Promise.all(aCharger.map((e) => Savoirs.charger(e.id))).then(() => {
      niveau = combiner(entree.id);
      document.documentElement.dataset.niveau = entree.id; // couleur de la classe (css/site.css)
      ecrireLocal(CLE_NIVEAU, entree.id);
      // Le niveau est aussi retenu pour chaque prénom (frère et sœur sur la même tablette)
      if (joueur) profils.enregistrerReglages(joueur, "general", { niveau: entree.id });
      progression = joueur ? new Savoirs.Progression(joueur) : null;
    });
  }

  // Le lien de l'enseignant (jusqua) coche les chapitres vus, jusqu'à celui du lien
  function appliquerLien() {
    // Une révision générale ne change pas les réglages de l'élève
    if (!lien || lien.revision || !joueur || !niveau || (lien.niveau && lien.niveau !== niveau.id)) return;
    const chap = chapitre(lien.jusqua);
    if (!chap) return;
    const r = reglages(), choisi = chapitre(r.jusqua);
    const vus = chapitresACocher().filter((c) => c.ordre <= chap.ordre).map((c) => c.id);
    if (coches().includes("anciens")) vus.push("anciens");
    changerReglages({ lien: chap.id, jusqua: !choisi || choisi.ordre < chap.ordre ? chap.id : choisi.id, portee: "tout", coches: vus.join(",") });
    lien.jusqua = null;
    casesOuvertes = false;
  }

  // ---------- Dessin d'une rosace en vitrail (un triangle par savoir) ----------

  // Polygone régulier découpé en triangles depuis le centre, côté du haut horizontal.
  // Moins de 6 savoirs : chaque savoir est répété (triangles k, k + n, k + 2n…) pour garder
  // au moins 6 vitraux et une figure symétrique, comme une vraie rosace.
  function rosace(etats, idTheme, verrouille) {
    const n = Math.max(etats.length, 1);
    const cotes = n * Math.ceil(6 / n);
    const R = 44;
    const point = (k) => {
      const a = (-90 - 180 / cotes + 360 * k / cotes) * Math.PI / 180;
      return (50 + R * Math.cos(a)).toFixed(1) + " " + (50 + R * Math.sin(a)).toFixed(1);
    };
    let vitraux = "";
    for (let k = 0; k < cotes; k++) {
      vitraux += '<path class="p-' + (etats[k % n] || "nouveau") + '" d="M50 50 L' + point(k) + " L" + point(k + 1) + 'Z"/>';
    }
    return '<svg class="rosace theme-' + idTheme + (verrouille ? " verrouillee" : "") + '" viewBox="0 0 100 100" aria-hidden="true">' +
      vitraux + '<circle class="coeur" cx="50" cy="50" r="' + (n > 10 ? 9 : 7) + '"/></svg>';
  }

  function etatsChapitre(chap) {
    return niveau.savoirs.filter((s) => s.chap === chap.id).map((s) => progression.etatSavoir(COMPETENCES, s.id));
  }

  // ---------- Écran du prénom ----------

  function ecranPrenom() {
    barreSeance.hidden = true;
    const noms = profils.noms();
    afficher(
      '<section class="bienvenue">' +
      '<h1>' + (noms.length ? "Qui révise ?" : "Bienvenue !") + "</h1>" +
      (noms.length ? '<div class="liste-profils">' + noms.map((n, i) =>
        '<button class="bouton-profil" data-i="' + i + '"><span class="initiale" aria-hidden="true">' + m.echapper(n.charAt(0).toUpperCase()) + "</span>" + m.echapper(n) + "</button>").join("") + "</div>" +
        '<p class="separateur">ou</p>' : "") +
      '<form id="form-prenom" class="bloc">' +
      '<label class="champ"><span>' + (noms.length ? "Nouveau prénom" : "Comment t'appelles-tu ?") + "</span>" +
      '<input id="prenom" autocomplete="off" maxlength="20" placeholder="Ton prénom ou un pseudo" aria-describedby="aide-prenom"></label>' +
      '<p id="aide-prenom" class="aide aide-prenom">Ton prénom ou un pseudo, comme tu préfères.</p>' +
      // La classe dès le départ : sinon un élève de 5e ou de 3e commence sans le savoir en 4e
      (Savoirs.catalogue.length > 1
        ? '<div class="champ"><span id="titre-classe">Ta classe</span><div class="interrupteur choix-niveau" role="group" aria-labelledby="titre-classe">' +
          Savoirs.catalogue.map((n) => '<button type="button" data-classe="' + n.id + '" aria-pressed="' + (n.id === niveau.id) + '">' + m.echapper(n.titre) + "</button>").join("") +
          "</div></div>"
        : "") +
      '<p id="erreur-prenom" class="erreur" role="alert"></p>' +
      '<button class="bouton-principal" type="submit">C\'est parti</button>' +
      "</form>" +
      '<div class="actions"><button class="bouton-lien" data-action="recuperer">J\'ai déjà une progression sur un autre appareil</button></div>' +
      "</section>", "ecran-prenom");
    surClic('[data-action="recuperer"]', sauvegarde);

    ecran.querySelectorAll(".bouton-profil").forEach((b) => b.addEventListener("click", () => {
      profils.choisir(noms[+b.dataset.i]);
      changerJoueur();
    }));
    let classe = niveau.id;
    ecran.querySelectorAll("[data-classe]").forEach((b) => b.addEventListener("click", () => {
      classe = b.dataset.classe;
      ecran.querySelectorAll("[data-classe]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    }));
    ecran.querySelector("#form-prenom").addEventListener("submit", (e) => {
      e.preventDefault();
      const erreur = profils.ajouter(ecran.querySelector("#prenom").value);
      if (erreur) { ecran.querySelector("#erreur-prenom").textContent = erreur; return; }
      profils.enregistrerReglages(profils.actif(), "general", { niveau: classe });
      changerJoueur();
    });
    if (!noms.length) ecran.querySelector("#prenom").focus();
  }

  function changerJoueur() {
    joueur = profils.actif();
    const sien = (profils.reglages(joueur, "general") || {}).niveau;
    chargerNiveau((lien && lien.niveau) || sien || niveau.id).then(() => {
      appliquerLien();
      apresLien();
    });
  }

  // ---------- Accueil ----------

  function accueil() {
    // Revenir en arrière dans l'historique : l'accueil est alors affiché par l'événement popstate
    if (history.state && history.state.memo) { history.back(); return; }
    if (!joueur) return ecranPrenom();
    seance = null;
    barreSeance.hidden = true;
    const r = reglages();
    // Deux choix : un seul chapitre (menu) ou plusieurs (cases à cocher, tous à égalité)
    const seul = unSeul(), chapSeul = chapitreSeul();
    const mode = modeChoisi();
    const jouables = savoirsJouables();
    const sus = jouables.filter((s) => progression.etatSavoir(COMPETENCES, s.id) === "su").length;

    // Deux boutons qu'on peut allumer ensemble (au départ, les deux) ; il en reste toujours au moins un
    const bouton = (id, titre) => '<button class="puce-mode" data-mode="' + id + '" aria-pressed="' + (mode === id || mode === "mixte") + '">' + titre + "</button>";
    const modes = bouton("apprendre", "Le cours") + bouton("appliquer", "Les exercices");

    // Aperçu des rosaces : les 12 chapitres débloqués les plus récents
    const rosaces = niveau.chapitres.filter((c) => !c.revision).sort((a, b) => a.ordre - b.ordre).filter((c) => debloque(c)).slice(-12)
      .map((c) => rosace(etatsChapitre(c), theme(c.id))).join("");

    afficher(
      '<section class="accueil">' +
      '<h1 class="bonjour">Bonjour <span>' + m.echapper(joueur) + "</span></h1>" +
      '<p class="sous-titre">' + NB_CARTES + " cartes pour réviser tes savoirs de maths, à ton rythme.</p>" +
      '<div class="bloc reglages">' +
      (Savoirs.catalogue.length > 1
        ? '<div class="champ"><span id="titre-niveau">Mon niveau</span><div class="interrupteur choix-niveau" role="group" aria-labelledby="titre-niveau">' +
          Savoirs.catalogue.map((n) => '<button data-niveau="' + n.id + '" aria-pressed="' + (n.id === niveau.id) + '">' + m.echapper(n.titre) + "</button>").join("") +
          "</div></div>"
        : "") +
      '<div class="champ"><span id="titre-portee">Sur quoi veux-tu travailler ?</span><div class="interrupteur choix-portee" role="group" aria-labelledby="titre-portee">' +
      '<button data-portee="seul" aria-pressed="' + seul + '">Un seul chapitre</button>' +
      '<button data-portee="tout" aria-pressed="' + !seul + '">Plusieurs chapitres</button></div></div>' +
      // Pour un chapitre seul, on peut aussi choisir les acquis des années précédentes
      (seul ? '<label class="champ"><span>Quel chapitre veux-tu travailler ?</span><select id="choix-chap">' +
        niveau.chapitres.filter((c) => !c.revision).sort((a, b) => a.ordre - b.ordre).map((c) =>
          '<option value="' + c.id + '"' + (c === chapSeul ? " selected" : "") + (prepare(c) ? "" : " disabled") + ">" +
          (c.ordre ? c.ordre + ". " : "") + m.typo(c.titre) + (prepare(c) ? "" : " (bientôt)") + "</option>").join("") +
        "</select></label>" : casesChapitres()) +
      '<p class="aide" id="aide-cases" hidden>Coche au moins un chapitre pour jouer.</p>' +
      '<p id="avertissement" class="avertissement" hidden><span aria-hidden="true">!</span> Ce chapitre n\'a peut-être pas encore été vu en classe.</p>' +
      "</div>" +
      '<h2 id="titre-modes" class="titre-modes">Que veux-tu réviser ?</h2>' +
      '<div class="modes" role="group" aria-labelledby="titre-modes">' + modes + "</div>" +
      '<button id="jouer" class="bouton-principal grand">Jouer</button>' +
      '<button id="voir-bilan" class="apercu-jardin">' +
      '<span class="mini-jardin" aria-hidden="true">' + rosaces + "</span>" +
      '<span class="apercu-texte"><strong>Mon bilan</strong><span>' +
      (sus ? pluriel(sus, "savoir su", "savoirs sus") + " sur " + jouables.length : "Tes rosaces attendent leurs premières couleurs") +
      "</span></span><span class=\"fleche\" aria-hidden=\"true\">›</span></button>" +
      '<p class="serie">' + texteSerie() + "</p>" +
      // Visible seulement quand le navigateur propose l'installation (Chrome ou Edge, sur Android ou ordinateur), et sur Samsung Internet pour y conseiller Chrome
      '<button id="installer" class="bouton-secondaire bouton-installer"' + (invitation || (surSamsungInternet() && !dejaInstallee()) ? "" : " hidden") + ">Installer MémoMaths sur cet appareil</button>" +
      "</section>", "ecran-accueil");

    majAvertissement();
    ecran.querySelectorAll("[data-niveau]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.niveau === niveau.id) return;
      chargerNiveau(b.dataset.niveau).then(() => {
        appliquerLien();
        accueil();
        const meme = ecran.querySelector('[data-niveau="' + b.dataset.niveau + '"]');
        if (meme) meme.focus();
      });
    }));
    // Sur téléphone et tablette, la liste des chapitres resterait ouverte (roue de l'iPhone) : on la referme, et on ne
    // redonne le focus au menu qu'avec une souris ou un clavier (sinon la liste se rouvrirait)
    if (seul) ecran.querySelector("#choix-chap").addEventListener("change", (e) => {
      e.target.blur();
      changerReglages({ seul: e.target.value });
      accueil();
      if (window.matchMedia("(pointer: fine)").matches) ecran.querySelector("#choix-chap").focus();
    });
    else activerCases();
    ecran.querySelectorAll("[data-portee]").forEach((b) => b.addEventListener("click", () => {
      if ((b.dataset.portee === "seul") === seul) return;
      changerReglages({ portee: b.dataset.portee });
      casesOuvertes = b.dataset.portee === "tout";
      accueil();
      const meme = ecran.querySelector('[data-portee="' + b.dataset.portee + '"]');
      if (meme) meme.focus();
    }));
    ecran.querySelectorAll(".puce-mode").forEach((b) => b.addEventListener("click", () => {
      const autre = b.dataset.mode === "apprendre" ? "appliquer" : "apprendre";
      // Les deux allumés : on éteint celui touché. Un seul allumé : on allume l'autre, ou on change si c'est le même
      changerReglages({ mode: modeChoisi() === "mixte" || modeChoisi() === b.dataset.mode ? autre : "mixte" });
      ecran.querySelectorAll(".puce-mode").forEach((x) => x.setAttribute("aria-pressed", modeChoisi() === "mixte" || modeChoisi() === x.dataset.mode));
    }));
    surClic("#jouer", jouerChoix);
    surClic("#voir-bilan", bilan);
    surClic("#installer", installer);
  }

  // Première visite : « Un seul chapitre », le plus simple. Ensuite, le dernier choix de l'élève est retenu ;
  // un ancien élève qui avait choisi un chapitre atteint garde plusieurs chapitres.
  function unSeul() {
    const r = reglages();
    return r.portee ? r.portee === "seul" : !r.jusqua;
  }

  // Bouton « Jouer » : selon le choix fait à l'accueil
  function jouerChoix() { casesOuvertes = false; if (unSeul()) reviser(chapitreSeul().id); else reviserCoches(); }

  // « Un seul chapitre » : le chapitre choisi pour cela, sinon celui où en est l'élève
  function chapitreSeul() {
    const c = chapitre(reglages().seul);
    return c && !c.revision && prepare(c) ? c : chapitreChoisi();
  }

  // ---------- « Plusieurs chapitres » : les cases à cocher ----------
  // Au départ, les chapitres déjà vus sont cochés ; ensuite, le choix de l'élève est retenu.
  // « anciens » : la case « Révisions des années précédentes », décochée au départ

  function chapitresACocher() {
    return niveau.chapitres.filter((c) => !anterieur(c) && prepare(c)).sort((a, b) => a.ordre - b.ordre);
  }
  function coches() {
    const r = reglages().coches;
    const possibles = chapitresACocher().map((c) => c.id).concat("anciens");
    if (typeof r === "string") return r.split(",").filter((id) => possibles.includes(id));
    return possibles.filter((id) => id !== "anciens" && debloque(chapitre(id)));
  }

  // Résumé des chapitres cochés : « Chapitres 1 à 4, 7 · 2 autres »
  function resumeCoches(choix) {
    const chaps = choix.filter((id) => id !== "anciens").map(chapitre);
    const nums = chaps.filter((c) => c.ordre).map((c) => c.ordre).sort((a, b) => a - b), morceaux = [];
    for (let i = 0; i < nums.length; i++) {
      let j = i;
      while (nums[j + 1] === nums[j] + 1) j++;
      if (j - i >= 2) { morceaux.push(nums[i] + " à " + nums[j]); i = j; } else morceaux.push(String(nums[i]));
    }
    const textes = morceaux.length ? [(nums.length > 1 ? "Chapitres " : "Chapitre ") + morceaux.join(", ")] : [];
    const autres = chaps.filter((c) => !c.ordre);
    if (autres.length === 1 || !nums.length) autres.forEach((c) => textes.push(c.titre));
    else if (autres.length) textes.push(autres.length + " autres");
    if (choix.includes("anciens")) textes.push("Années précédentes");
    return textes.join(" · ") || "Touche ici pour cocher";
  }

  function casesChapitres() {
    const choix = coches();
    const ligne = (id, num, texte) => '<label class="case"><input type="checkbox" value="' + id + '"' + (choix.includes(id) ? " checked" : "") + '><span class="case-num" aria-hidden="true">' + num + '</span><span class="case-titre">' + texte + '</span><span class="case-coche" aria-hidden="true"></span></label>';
    return '<details class="cases"' + (casesOuvertes || !choix.length ? " open" : "") + '><summary><b class="cases-nb"></b><span class="cases-resume"><strong></strong><span></span></span><span class="cases-modifier"></span></summary>' +
      '<fieldset><legend class="sr">Coche les chapitres à réviser</legend>' +
      // En haut : en bas d'une longue liste, personne ne la verrait
      '<div class="cases-anciens">' + ligne("anciens", "+", "Révisions des années précédentes") + "</div>" +
      '<button type="button" class="tout-cocher"></button>' +
      '<div class="cases-liste">' + chapitresACocher().map((c) => ligne(c.id, c.ordre || "•", m.typo(c.titre))).join("") + "</div>" +
      "</fieldset></details>";
  }

  function activerCases() {
    const cases = [...ecran.querySelectorAll(".cases input")], bloc = ecran.querySelector(".cases"), tout = ecran.querySelector(".tout-cocher");
    const annee = cases.filter((x) => x.value !== "anciens");
    const montrer = () => {
      const choix = coches(), n = choix.filter((id) => id !== "anciens").length;
      ecran.querySelector(".cases-nb").textContent = n;
      ecran.querySelector(".cases-resume strong").textContent = n > 1 ? "chapitres cochés" : "chapitre coché";
      ecran.querySelector(".cases-resume span").textContent = resumeCoches(choix);
      ecran.querySelector(".cases-modifier").textContent = bloc.open ? "Fermer" : "Modifier";
      tout.textContent = annee.every((x) => x.checked) ? "Tout décocher" : "Tout cocher";
      ecran.querySelector("#aide-cases").hidden = choix.length > 0;
      ecran.querySelector("#jouer").disabled = !choix.length;
      majAvertissement();
    };
    const maj = () => { changerReglages({ coches: cases.filter((x) => x.checked).map((x) => x.value).join(",") }); montrer(); };
    cases.forEach((x) => x.addEventListener("change", maj));
    tout.addEventListener("click", () => {
      const cocher = !annee.every((x) => x.checked);
      annee.forEach((x) => { x.checked = cocher; });
      maj();
    });
    bloc.addEventListener("toggle", () => { if (!bloc.isConnected) return; casesOuvertes = bloc.open; montrer(); });
    montrer();
  }

  function reviserCoches() {
    const choix = coches();
    if (!choix.length) { accueil(); return; }
    toutReviser({ type: choix.includes("anciens") ? "brevet" : "commun", chapitres: choix.filter((id) => id !== "anciens"), seulementAnciens: choix.join() === "anciens" });
  }

  // Chapitre peut-être pas encore vu : au-delà du lien de l'enseignant
  function majAvertissement() {
    const lienChap = chapitre(reglages().lien), zone = ecran.querySelector("#avertissement");
    const seul = unSeul(), choix = seul ? [chapitreSeul().id] : coches().filter((id) => id !== "anciens");
    zone.hidden = !(lienChap && choix.some((id) => chapitre(id).ordre > lienChap.ordre));
    zone.lastChild.textContent = (seul ? " Ce chapitre" : " Un chapitre coché") + " n'a peut-être pas encore été vu en classe.";
  }

  // Encouragement discret : jamais de reproche quand la série s'arrête
  function texteSerie() {
    const auj = Savoirs.Progression.aujourdhui();
    const semaine = profils.jours(joueur).filter((j) => auj - j < 7).length;
    if (semaine >= 2) return "Tu as travaillé " + semaine + " jours cette semaine.";
    if (profils.jours(joueur).includes(auj)) return "Tu as déjà travaillé aujourd'hui.";
    return "";
  }

  // ---------- Séance ----------

  // Ce que l'élève révise : "apprendre" (le cours), "appliquer" (les exercices) ou "mixte" (les deux, au départ)
  function modeChoisi() {
    const choix = reglages().mode;
    return choix === "apprendre" || choix === "appliquer" ? choix : "mixte";
  }

  // Un seul chapitre : la même séance, avec ce chapitre seulement
  function reviser(idChap) {
    const c = chapitre(idChap);
    if (!c) { accueil(); return; }
    toutReviser({ type: "commun", chapitres: [c.id], chapitre: c.id });
  }

  // ---------- Révision de plusieurs chapitres (« Plusieurs chapitres », liens de contrôle commun et de brevet) ----------
  // Tous les chapitres ont la même chance, sans priorité au dernier : une carte par chapitre, puis un nouveau tour
  // s'il en manque. Dans un chapitre, la répétition espacée choisit la carte (ratée ou jamais vue d'abord).

  // Une carte par chapitre, puis d'autres tours jusqu'à nb cartes. Les chapitres les moins présents dans « deja »
  // passent d'abord, dans un ordre au hasard. Un exercice d'entraînement peut revenir, avec d'autres valeurs,
  // quand il n'y a plus d'autre carte (rejouer).
  function tirerParChapitre(mode, cartes, nb, deja, rejouer) {
    const competence = mode.competenceDe ? (s) => mode.competenceDe(s, progression) : mode.competence;
    const presence = (id) => deja.filter((t) => t.carte.chap === id).length;
    const piles = () => Savoirs.melanger([...new Set(cartes.map((c) => c.chap))]).sort((a, b) => presence(a) - presence(b))
      .map((id) => { const siennes = cartes.filter((c) => c.chap === id); return progression.choisir(competence, siennes, siennes.length); });
    const tirees = [];
    let reste = piles();
    while (tirees.length < nb) {
      if (!reste.some((p) => p.length)) {
        cartes = cartes.filter((c) => c.type === "technique");
        if (!rejouer || !cartes.length) break;
        reste = piles();
      }
      for (const p of reste) if (p.length && tirees.length < nb) tirees.push({ carte: Object.assign({}, p.shift()), mode: mode });
    }
    return tirees;
  }

  // options : type ("commun" : l'année seulement ; "brevet" : avec les années précédentes),
  // jusqua (dernier chapitre, sinon toute l'année pour le brevet et le chapitre de l'élève pour un contrôle commun),
  // chapitres (liste précise, à la place de jusqua), seulementAnciens (aucun chapitre de l'année),
  // chapitre (révision d'un seul chapitre : son nom reste affiché)
  function toutReviser(options) {
    const liste = (options.chapitres || []).map(chapitre).filter((c) => c && (options.chapitre || prepare(c)));
    const pretes = chapitresAnnee().filter(prepare);
    const demande = chapitre(options.jusqua);
    const limite = liste.length ? liste.reduce((a, b) => (b.ordre > a.ordre ? b : a))
      : demande && demande.ordre ? pretes.filter((c) => c.ordre <= demande.ordre).pop() || pretes[0]
      : options.type === "brevet" ? pretes[pretes.length - 1] : chapitreChoisi();
    const deLAnnee = (c) => !options.seulementAnciens && (liste.length ? liste.includes(c) : !anterieur(c) && debloque(c, limite));
    const ancien = (c) => options.type === "brevet" && anterieur(c) && !liste.includes(c) && debloque(c, limite);
    const ouvert = (id) => { const c = chapitre(id); return !!c && (deLAnnee(c) || ancien(c)); };
    const savoirs = niveau.savoirs.filter((s) => ouvert(s.chap));
    const cours = Savoirs.modes.find((md) => md.id === "apprendre"), exercices = Savoirs.modes.find((md) => md.id === "appliquer");
    const cartesDe = (mode) => mode.cartes(savoirs, niveau, ouvert).filter((c) => ouvert(c.chap));
    const deLan = (c) => deLAnnee(chapitre(c.chap));
    const tirees = [];
    const ajouter = (mode, cartes, nb, rejouer) => { if (nb > 0) tirees.push(...tirerParChapitre(mode, cartes, nb, tirees, rejouer)); };
    // Le cours, les exercices, ou la moitié de chaque ; les années précédentes en ont 3 sur 10 en tout
    const choix = modeChoisi(), moitie = NB_CARTES / 2, vieux = Math.round(NB_CARTES * PART_ANCIENS);
    const parts = choix === "mixte" ? [[cours, moitie, Math.ceil(vieux / 2)], [exercices, moitie, Math.floor(vieux / 2)]]
      : [[choix === "appliquer" ? exercices : cours, NB_CARTES, vieux]];
    for (const [mode, nb, nbVieux] of parts) {
      const cartes = cartesDe(mode), annee = cartes.filter(deLan), anciens = cartes.filter((c) => !deLan(c)), avant = tirees.length;
      ajouter(mode, anciens, annee.length ? nbVieux : nb, !annee.length);
      ajouter(mode, annee, nb - (tirees.length - avant), true);
    }
    // Pas assez de cartes (petit chapitre) : on complète avec l'autre sorte
    for (const mode of [exercices, cours]) {
      const pris = new Set(tirees.filter((t) => t.mode === mode).map((t) => t.carte.id));
      const libres = cartesDe(mode).filter((c) => !pris.has(c.id) || c.type === "technique");
      ajouter(mode, libres, NB_CARTES - tirees.length, true);
    }
    if (!tirees.length) { accueil(); return; }
    const melange = Savoirs.melanger(tirees);
    seance = { cartes: melange.map((t) => t.carte), modes: melange.map((t) => t.mode), i: 0, resultats: [], revision: options, chapitre: options.chapitre };
    afficherCarte();
  }

  // Refaire les cartes ratées, chacune dans son mode ; « Nouvelle séance » reprend ensuite la même révision
  function refaire(cartes, modes, avant) {
    seance = { mode: avant.mode, cartes: cartes, modes: modes, i: 0, resultats: [], rattrapage: true, chapitre: avant.chapitre, revision: avant.revision };
    afficherCarte();
  }

  // Mode de la carte en cours (une révision de chapitre mélange les modes)
  function modeCarte(i) { return seance.modes ? seance.modes[i] : seance.mode; }

  function majBarreSeance() {
    barreSeance.hidden = false;
    barreSeance.innerHTML =
      '<span class="compteur">' + Math.min(seance.i + 1, seance.cartes.length) + " / " + seance.cartes.length + "</span>" +
      '<span class="segments" aria-hidden="true">' + seance.cartes.map((c, i) => {
        const r = seance.resultats[i];
        return '<span class="segment' + (r === true ? " juste" : r === false ? " faux" : i === seance.i ? " courant" : "") + '"></span>';
      }).join("") + "</span>";
  }

  function afficherCarte() {
    const savoir = seance.cartes[seance.i];
    const mode = modeCarte(seance.i);
    const chap = chapitre(savoir.chap);
    // « Quel outil ? » (et « J'applique » pour un savoir déjà su, une fois sur deux) : le chapitre et le type
    // du savoir donneraient la réponse, on ne les montre pas (sauf quand on révise justement ce chapitre)
    const contexte = { jouables: savoirsJouables(), niveau: niveau, progression: progression };
    const cache = !seance.chapitre && (mode.masquerChapitre || (!!mode.masquer && mode.masquer(savoir, contexte)));
    contexte.masque = cache;
    majBarreSeance();
    afficher(
      '<article class="carte theme-' + (cache ? "neutre" : theme(chap.id)) + '" data-savoir="' + savoir.id + '">' +
      '<div class="carte-tete"><span class="puce-chap">' + m.typo(cache ? mode.etiquetteMasquee || "Problème" : chap.titre + (chap.revision ? " (" + chap.origine + ")" : "")) + "</span>" +
      '<span class="type">' + (cache ? "" : TYPES[savoir.type] || "") + "</span></div>" +
      '<div class="carte-corps"></div>' +
      '<div class="carte-pied" hidden></div>' +
      "</article>", "ecran-carte");

    const pied = ecran.querySelector(".carte-pied");
    mode.afficher(savoir, ecran.querySelector(".carte-corps"), (juste) => {
      progression.noter(mode.competenceDe ? savoir._competence : mode.competence, savoir.id, juste);
      seance.resultats[seance.i] = juste;
      majBarreSeance();
      const derniere = seance.i === seance.cartes.length - 1;
      pied.innerHTML =
        '<p class="verdict ' + (juste ? "juste" : "faux") + '"><span class="icone" aria-hidden="true">' + (juste ? "✓" : "✗") + "</span>" +
        (juste ? hasard(BRAVO) : (mode.competenceDe && savoir._messageFaux) || mode.messageFaux || "Pas tout à fait : la bonne réponse est en bleu.") + "</p>" +
        (savoir.note ? '<p class="note"><strong>' + (savoir.etiquetteNote || "À retenir") + " :</strong> " + m.texte(savoir.note) + "</p>" : "") +
        // Schéma montré seulement après la réponse (il la donnerait), voir js/moteur/figures.js
        (savoir.figure && savoir.figure.moment === "apres" ? Savoirs.figures.bloc(savoir.figure) : "") +
        '<button id="suivant" class="bouton-principal">' + (derniere ? "Voir le bilan" : "Suivant") + "</button>";
      pied.hidden = false;
      ecran.querySelectorAll(".correction, .note").forEach((b) => { if (!b.hidden) m.ajuster(b); });
      const suivant = pied.querySelector("#suivant");
      suivant.addEventListener("click", () => {
        if (derniere) finSeance();
        else { seance.i++; afficherCarte(); }
      });
      suivant.focus({ preventScroll: true });
      pied.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }, contexte);
    ecran.querySelectorAll(".question").forEach((b) => m.ajuster(b));
    ecran.querySelectorAll(".proposition .contenu").forEach((b) => m.ajuster(b, true));
  }

  // ---------- Fin de séance ----------

  function finSeance() {
    profils.noterJour(joueur, Savoirs.Progression.aujourdhui());
    barreSeance.hidden = true;
    const justes = seance.cartes.filter((c, i) => seance.resultats[i]);
    const ratees = seance.cartes.filter((c, i) => !seance.resultats[i]);
    // Séance « Je m'entraîne » : on parle d'exercices réussis ; sinon de savoirs retenus
    const exercices = seance.cartes.every((c, i) => modeCarte(i).id === "appliquer");
    const melange = !exercices && seance.cartes.some((c, i) => modeCarte(i).id === "appliquer");
    const reussis = melange ? pluriel(justes.length, "bonne réponse", "bonnes réponses") : exercices ? pluriel(justes.length, "exercice réussi", "exercices réussis") : pluriel(justes.length, "savoir retenu", "savoirs retenus");
    let message;
    if (!ratees.length && seance.rattrapage) message = (justes.length > 1 ? "Les " + justes.length + " cartes ratées sont rattrapées. Elles reviendront" : "La carte ratée est rattrapée. Elle reviendra") + " bientôt pour vérifier.";
    else if (!ratees.length) message = reussis + " aujourd'hui. Superbe séance !";
    else if (!justes.length) message = (melange ? "Ces cartes" : exercices ? "Ces exercices" : "Ces savoirs") + " reviendront demain : c'est en se trompant qu'on apprend.";
    // Séance difficile : on met en avant ce qui est réussi, sans compter ce qui est raté
    else if (justes.length < ratees.length) message = reussis + " aujourd'hui. Les autres reviendront bientôt : c'est en se trompant qu'on apprend.";
    else message = reussis + " aujourd'hui, " + ratees.length + " à revoir demain.";

    afficher(
      '<section class="fin">' +
      '<div class="fin-tete">' +
      '<div class="fin-cercles" aria-hidden="true">' + seance.cartes.map((c, i) =>
        '<span class="rond ' + (seance.resultats[i] ? "juste" : "faux") + '">' + (seance.resultats[i] ? "✓" : "✗") + "</span>").join("") + "</div>" +
      "<h1>" + (ratees.length <= justes.length ? hasard(["Belle séance !", "Bien travaillé !"]) : "Séance terminée") + "</h1>" +
      '<p class="message">' + message + "</p></div>" +
      '<div class="actions">' +
      (ratees.length ? '<button id="refaire" class="bouton-principal">Refaire ' + (ratees.length > 1 ? "les " + ratees.length + " cartes ratées" : "la carte ratée") + "</button>" : "") +
      '<button id="encore" class="bouton-' + (ratees.length ? "secondaire" : "principal") + '">' + (seance.chapitre ? "Encore ce chapitre" : "Nouvelle séance") + "</button>" +
      "</div>" +
      '<ul class="resultats">' + seance.cartes.map((c, i) => {
        const ok = seance.resultats[i];
        return '<li class="' + (ok ? "juste" : "faux") + '"><span class="pastille" aria-hidden="true">' + (ok ? "✓" : "✗") + "</span>" +
          '<div><span class="sr">' + (ok ? "Juste : " : "À revoir : ") + "</span><strong>" + m.texte(c.titre) + "</strong>" +
          (ok ? "" : '<span class="rappel">' + m.texte(c.reponse) + "</span>") + "</div></li>";
      }).join("") + "</ul>" +
      '<div class="actions"><button id="vers-bilan" class="bouton-secondaire">Mon bilan</button>' +
      '<button id="vers-accueil" class="bouton-lien">Accueil</button></div>' +
      "</section>", "ecran-fin");

    // Refaire les ratées, chacune dans son mode (une révision de chapitre mélange les modes)
    const indicesRates = Savoirs.melanger(seance.cartes.map((c, i) => i).filter((i) => !seance.resultats[i]));
    const modesRates = seance.modes ? indicesRates.map((i) => seance.modes[i]) : null;
    const revision = seance.revision;
    const avant = seance;
    surClic("#refaire", () => refaire(indicesRates.map((i) => avant.cartes[i]), modesRates, avant));
    surClic("#encore", () => (revision ? toutReviser(revision) : jouerChoix()));
    surClic("#vers-bilan", bilan);
    surClic("#vers-accueil", accueil);
  }

  // ---------- Mon bilan : une rosace par chapitre ----------

  // Les 3 chapitres les plus fragiles : la plus grande part de réponses à revoir (une hésitation compte pour moitié),
  // cours et exercices ensemble. Seulement ceux où quelque chose est à revoir.
  function chapitresFragiles() {
    return niveau.chapitres.map((c) => {
      const etats = etatsChapitre(c).concat(niveau.techniques.filter((t) => t.chap === c.id).map((t) => progression.etat("appliquer", t.cle))).filter((e) => e !== "nouveau");
      const rates = etats.filter((e) => e === "a-revoir").length, hesitants = etats.filter((e) => e === "hesitant").length;
      return { c: c, rates: rates, force: etats.length ? (rates + hesitants / 2) / (etats.length + 1) : 0 }; // + 1 : une seule erreur isolée compte moins
    }).filter((x) => x.rates).sort((a, b) => b.force - a.force || b.rates - a.rates).slice(0, 3);
  }

  function bilan() {
    seance = null;
    barreSeance.hidden = true;
    const ETATS = { su: "su", hesitant: "hésitant", "a-revoir": "à revoir", nouveau: "jamais vu" };
    // L'année en cours d'abord, puis les révisions des années précédentes (la plus récente d'abord)
    const groupes = [{ titre: "", origine: niveau.id }].concat(anneesRevisees().reverse().map((a) => ({ titre: "Révisions de " + a, origine: a })));
    const tous = savoirsJouables().map((s) => progression.etatSavoir(COMPETENCES, s.id));
    const nbSus = tous.filter((e) => e === "su").length;
    const fragiles = chapitresFragiles();

    afficher(
      '<section class="bilan">' +
      "<h1>Mon bilan</h1>" +
      (fragiles.length ? '<div class="priorites"><h2>À revoir en priorité</h2>' +
        fragiles.map((x) => '<button class="priorite" data-reviser="' + x.c.id + '"><b>' + x.rates + '</b><span><strong>' + m.typo(x.c.titre + (x.c.revision ? " (" + x.c.origine + ")" : "")) + "</strong>" +
          (x.rates > 1 ? "cartes à revoir" : "carte à revoir") + '</span><span class="priorite-lien">Réviser</span></button>').join("") +
        (fragiles.length > 1 ? '<button id="reviser-fragiles" class="bouton-principal">Réviser ces ' + fragiles.length + " chapitres</button>" : "") + "</div>" : "") +
      '<p class="sous-titre">' + (nbSus ? "Chaque savoir su colore un vitrail de tes rosaces : " + pluriel(nbSus, "savoir su", "savoirs sus") + " pour l'instant."
        : "Chaque savoir su colorera un vitrail de tes rosaces.") + "</p>" +
      '<ul class="legende">' + Object.keys(ETATS).map((e) => '<li><span class="echantillon e-' + e + '" aria-hidden="true"></span>' + ETATS[e] + "</li>").join("") + "</ul>" +
      groupes.map((g) => (g.titre ? '<h2 class="groupe-titre">' + g.titre + "</h2>" : "") +
      '<div class="jardin">' + niveau.chapitres.filter((c) => c.origine === g.origine && niveau.savoirs.some((s) => s.chap === c.id))
        .sort((a, b) => a.ordre - b.ordre).map((c) => {
        const savoirs = niveau.savoirs.filter((s) => s.chap === c.id);
        const etats = savoirs.map((s) => progression.etatSavoir(COMPETENCES, s.id));
        const ouvert = debloque(c);
        const sus = etats.filter((e) => e === "su").length;
        return '<details class="parcelle theme-' + theme(c.id) + (ouvert ? "" : " verrouillee") + '">' +
          "<summary>" + rosace(etats, theme(c.id), !ouvert) +
          '<span class="parcelle-titre">' + m.typo(c.titre) + "</span>" +
          '<span class="parcelle-compte">' + (ouvert ? sus + " / " + savoirs.length + " sus" : "Pas encore choisi") + "</span></summary>" +
          '<ul class="liste-savoirs">' + savoirs.map((s, i) =>
            '<li><span class="echantillon e-' + etats[i] + '" aria-hidden="true"></span><span class="sr">' + ETATS[etats[i]] + " : </span>" + m.texte(s.titre) + "</li>").join("") + "</ul>" +
          '<button class="bouton-secondaire bouton-reviser" data-reviser="' + c.id + '">Réviser ce chapitre</button>' +
          "</details>";
      }).join("") + "</div>").join("") +
      '<div class="actions"><button id="jouer-bilan" class="bouton-principal">Jouer</button>' +
      '<button id="vers-accueil" class="bouton-lien">Accueil</button></div>' +
      "</section>", "ecran-bilan");

    surClic("#jouer-bilan", jouerChoix);
    surClic("#reviser-fragiles", () => toutReviser({ type: "commun", chapitres: fragiles.map((x) => x.c.id) }));
    ecran.querySelectorAll("[data-reviser]").forEach((b) => b.addEventListener("click", () => reviser(b.dataset.reviser)));
    surClic("#vers-accueil", accueil);
  }

  // ---------- Changer d'appareil : code ou lien de sauvegarde ----------

  // Adresse à mettre dans le lien (impossible à connaître quand la page est ouverte depuis un fichier)
  function adresse() { return location.protocol.startsWith("http") ? location.origin + location.pathname : null; }

  // Copie un texte ; renvoie une promesse vraie si c'est fait, fausse si le navigateur refuse
  function copierTexte(texte) {
    if (!navigator.clipboard) return Promise.resolve(false);
    return navigator.clipboard.writeText(texte).then(() => true, () => false);
  }

  function sauvegarde() {
    barreSeance.hidden = true;
    const url = adresse();
    afficher(
      '<section class="sauvegarde">' +
      "<h1>Changer d'appareil</h1>" +
      (joueur
        ? '<div class="bloc">' +
          "<h2>Emporter ma progression</h2>" +
          "<p>Pour retrouver la progression de <strong>" + m.echapper(joueur) + "</strong> sur un autre téléphone ou ordinateur :</p>" +
          '<ol class="etapes"><li>Touche « Préparer l\'envoi ».</li>' +
          "<li>Envoie-toi le " + (url ? "lien (ou le code)" : "code") + " : message, e-mail…</li>" +
          "<li>Sur l'autre appareil, " + (url ? "ouvre le lien : MémoMaths propose de récupérer ta progression. Avec le code : " : "") +
          "menu, « Changer d'appareil », puis colle-le en bas de l'écran.</li></ol>" +
          '<button class="bouton-principal" data-action="creer">Préparer l\'envoi</button>' +
          '<div class="zone-code" hidden><div class="actions">' +
          (navigator.share && url ? '<button class="bouton-principal" data-action="partager">Envoyer…</button>' : "") +
          (url ? '<button class="bouton-secondaire" data-action="copier-lien">Copier le lien</button>' : "") +
          '<button class="bouton-secondaire" data-action="copier-code">Copier le code</button></div>' +
          '<p class="info" role="status"></p>' +
          '<details><summary>Voir le code</summary><textarea class="code" readonly rows="4" aria-label="Code de sauvegarde"></textarea></details>' +
          "</div></div>"
        : "") +
      '<div class="bloc">' +
      "<h2>Récupérer une progression</h2>" +
      '<label class="champ"><span>Colle ici le code reçu</span>' +
      '<textarea class="code code-a-importer" rows="4" placeholder="SAV1-…" autocomplete="off" spellcheck="false"></textarea></label>' +
      '<p class="erreur" role="alert"></p>' +
      '<button class="bouton-secondaire" data-action="importer">Récupérer</button>' +
      "</div>" +
      '<div class="actions"><button class="bouton-lien" data-action="retour">' + (joueur ? "Accueil" : "Retour") + "</button></div>" +
      "</section>", "ecran-sauvegarde");

    const zone = ecran.querySelector(".zone-code");
    const champCode = zone && zone.querySelector("textarea");
    const info = zone && zone.querySelector(".info");
    let code = "", lienSauvegarde = "";
    const action = (nom, f) => surClic('[data-action="' + nom + '"]', f);

    action("creer", () => {
      code = profils.exporter(joueur);
      lienSauvegarde = url ? url + "#importer=" + profils.codePourLien(code) : "";
      champCode.value = code;
      zone.hidden = false;
      info.textContent = "";
    });
    // Copie dans le presse-papiers ; si le navigateur refuse, on montre le texte sélectionné à copier à la main
    function copier(texte, quoi) {
      copierTexte(texte).then((ok) => {
        if (ok) { info.textContent = "✓ " + (quoi === "lien" ? "Lien copié." : "Code copié."); return; }
        champCode.value = texte;
        champCode.parentNode.open = true;
        champCode.focus();
        champCode.select();
        info.textContent = "Le " + quoi + " est sélectionné : copie-le (appui long, puis « Copier »).";
      });
    }
    action("copier-lien", () => copier(lienSauvegarde, "lien"));
    action("copier-code", () => copier(code, "code"));
    action("partager", () => {
      navigator.share({
        title: "MémoMaths – progression de " + joueur,
        text: "Pour retrouver la progression de " + joueur + " dans MémoMaths, ouvre ce lien sur l'autre appareil :",
        url: lienSauvegarde
      }).catch(() => { /* partage annulé */ });
    });
    action("importer", () => {
      const erreur = ecran.querySelector(".erreur");
      try { confirmerImport(profils.lireCode(ecran.querySelector(".code-a-importer").value)); } catch (e) { erreur.textContent = e.message; }
    });
    ecran.querySelector(".code-a-importer").addEventListener("input", () => { ecran.querySelector(".erreur").textContent = ""; });
    action("retour", () => (joueur ? accueil() : ecranPrenom()));
  }

  // Avant d'importer : dire ce qui va se passer et demander confirmation
  function confirmerImport(donnees) {
    barreSeance.hidden = true;
    const existant = profils.noms().find((n) => n.toLowerCase() === donnees.nom.toLowerCase());
    const cible = existant || donnees.nom;
    let nbFiches = 0;
    for (const n in donnees.progression) for (const c in donnees.progression[n]) nbFiches += Object.keys(donnees.progression[n][c]).length;
    afficher(
      '<section class="sauvegarde"><h1>Récupérer une progression</h1><div class="bloc">' +
      "<p>Ce code contient la progression de <strong>" + m.echapper(donnees.nom) + "</strong> (" + pluriel(nbFiches, "réponse mémorisée", "réponses mémorisées") + ").</p>" +
      "<p>" + (existant
        ? "Elle sera ajoutée à celle de <strong>" + m.echapper(cible) + "</strong> déjà présente sur cet appareil : pour chaque savoir, le résultat le plus récent est gardé. Rien n'est effacé."
        : "Le prénom <strong>" + m.echapper(cible) + "</strong> sera créé sur cet appareil.") + "</p>" +
      '<p class="erreur" role="alert"></p>' +
      '<div class="actions"><button class="bouton-principal" data-action="ok">Récupérer</button>' +
      '<button class="bouton-lien" data-action="annuler">Annuler</button></div>' +
      "</div></section>", "ecran-sauvegarde");
    surClic('[data-action="ok"]', () => {
      const erreur = profils.importer(donnees, cible);
      if (erreur) { ecran.querySelector(".erreur").textContent = erreur; return; }
      joueur = cible;
      const sien = (profils.reglages(joueur, "general") || {}).niveau;
      chargerNiveau(sien || niveau.id).then(() => {
        afficher('<section class="sauvegarde"><div class="bloc fin-import"><p class="verdict juste"><span class="icone" aria-hidden="true">✓</span>C\'est fait !</p>' +
          "<p>La progression de <strong>" + m.echapper(cible) + "</strong> est sur cet appareil.</p>" +
          '<button class="bouton-principal" data-action="accueil">Accueil</button></div></section>', "ecran-sauvegarde");
        surClic('[data-action="accueil"]', accueil);
      });
    });
    surClic('[data-action="annuler"]', () => (joueur ? accueil() : ecranPrenom()));
  }

  // Page ouverte depuis un lien de sauvegarde (…/#importer=SAV1-…) ? La partie après # reste sur l'appareil.
  function lireLienImport() {
    const trouve = location.hash.match(/^#importer=(.+)$/);
    if (!trouve) return null;
    history.replaceState(history.state, "", location.pathname + location.search); // pour ne pas réimporter en rechargeant
    try { return { donnees: profils.lireCode(decodeURIComponent(trouve[1])) }; } catch (e) { return { erreur: e.message }; }
  }

  function ouvrirLienImport(lu) {
    if (lu.donnees) { confirmerImport(lu.donnees); return; }
    afficher('<section class="sauvegarde"><h1>Lien de sauvegarde illisible</h1><div class="bloc">' +
      "<p>" + m.echapper(lu.erreur) + "</p>" +
      "<p>Le lien a peut-être été coupé en route. Demande-le à nouveau, ou utilise plutôt le code (menu, « Changer d'appareil »).</p>" +
      '<button class="bouton-principal" data-action="continuer">Continuer</button></div></section>', "ecran-sauvegarde");
    surClic('[data-action="continuer"]', accueil);
  }

  // ---------- À propos et confidentialité ----------

  function aPropos() {
    barreSeance.hidden = true;
    afficher(
      '<section class="a-propos"><h1>À propos</h1>' +
      '<div class="bloc"><h2>MémoMaths</h2>' +
      "<p>Une application pour apprendre et retenir les savoirs du cours de maths du collège (5e, 4e, 3e) : " +
      "formules, propriétés, définitions et règles. Sans chronomètre, sans classement.</p>" +
      "<p>Conçue par <strong>A. Clouteau, enseignant de mathématiques</strong>.</p></div>" +
      '<div class="bloc"><h2>Tes données</h2><ul class="points">' +
      "<li>Pas de compte, pas de mot de passe.</li>" +
      "<li>Ton prénom et ta progression restent <strong>sur cet appareil</strong>, dans ton navigateur. " +
      "Rien n'est envoyé à ton professeur ni à personne.</li>" +
      "<li>Pas de publicité, pas de mesure d'audience, aucun contenu chargé depuis un autre site.</li>" +
      "<li>Ton prénom ou un pseudo suffit : pas besoin de ton nom.</li>" +
      "<li>Le site est hébergé par GitHub Pages (GitHub, Inc.). Comme pour tout site internet, l'hébergeur enregistre " +
      "automatiquement quelques informations techniques sur les visites (par exemple l'adresse internet de l'appareil), " +
      "pour faire fonctionner et protéger le service. Ton prénom et tes réponses n'en font jamais partie.</li>" +
      "</ul>" +
      (joueur
        ? '<button class="bouton-secondaire bouton-effacer" data-action="effacer">Effacer « ' + m.echapper(joueur) + " » et sa progression</button>" +
          '<p class="aide confirmation" hidden>Tout ce qui concerne ce prénom sera effacé de cet appareil. Si tu veux le garder, fais d\'abord une sauvegarde (menu, « Changer d\'appareil »).</p>'
        : "") +
      "</div>" +
      '<div class="bloc"><h2>Licences</h2>' +
      "<p>Contenu (savoirs, énoncés, icônes) : © A. Clouteau, sous licence " +
      '<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a>. ' +
      "Tu peux le réutiliser et le partager en citant l'auteur, sans usage commercial, et sous la même licence.</p>" +
      "<p>Code de l'application : licence MIT. Affichage des formules : KaTeX (licence MIT), copié dans le site.</p>" +
      "<p>Détails dans les fichiers LICENCES.md et LICENSE.txt.</p></div>" +
      '<div class="actions"><button class="bouton-lien" data-action="retour">Accueil</button></div></section>', "ecran-a-propos");

    // Effacer en deux temps, pour éviter une fausse manœuvre
    const effacer = ecran.querySelector('[data-action="effacer"]');
    if (effacer) effacer.addEventListener("click", () => {
      const confirmation = ecran.querySelector(".confirmation");
      if (confirmation.hidden) {
        confirmation.hidden = false;
        effacer.textContent = "Oui, effacer « " + joueur + " »";
        effacer.classList.add("danger");
        return;
      }
      profils.supprimer(joueur);
      joueur = null;
      progression = null;
      accueil();
    });
    surClic('[data-action="retour"]', accueil);
  }

  // ---------- Menu ----------

  function ouvrirMenu() {
    menu.innerHTML =
      '<div class="menu-tete"><h2>Menu</h2><button class="bouton-icone" data-action="fermer" aria-label="Fermer">✕</button></div>' +
      (joueur ? '<p class="menu-joueur">Profil : <strong>' + m.echapper(joueur) + "</strong></p>" : "") +
      '<button class="menu-item" data-action="bilan">Mon bilan</button>' +
      '<button class="menu-item" data-action="prenom">Changer de profil</button>' +
      '<button class="menu-item" data-action="sauvegarde">Changer d\'appareil <small>sauvegarde</small></button>' +
      (dejaInstallee() ? "" : '<button class="menu-item" data-action="installer">Installer sur cet appareil</button>') +
      '<button class="menu-item" data-action="a-propos">À propos et confidentialité</button>' +
      '<p class="menu-info">MémoMaths fonctionne sans compte : ta progression reste sur cet appareil.</p>';
    menu.showModal();
  }

  menu.addEventListener("click", (e) => {
    if (e.target === menu) { menu.close(); return; } // clic à côté de la fenêtre
    const b = e.target.closest("button");
    if (!b) return;
    const action = b.dataset.action;
    if (!action) return;
    menu.close();
    if (action === "bilan" && joueur) bilan();
    if (action === "prenom") ecranPrenom();
    if (action === "sauvegarde") sauvegarde();
    if (action === "a-propos") aPropos();
    if (action === "installer") installer();
  });

  document.getElementById("btn-menu").addEventListener("click", ouvrirMenu);
  document.getElementById("btn-accueil").addEventListener("click", () => { if (niveau) accueil(); });

  // Bouton « retour » du téléphone ou du navigateur
  window.addEventListener("popstate", () => {
    if (menu.open) menu.close();
    if (niveau) accueil();
  });

  // Lien de l'enseignant (ou de sauvegarde) ouvert alors que la page était déjà affichée
  window.addEventListener("hashchange", () => {
    const lu = lireLienImport();
    if (lu && niveau) { ouvrirLienImport(lu); return; }
    lien = lireLien();
    if (!lien || !niveau) return;
    const suite = lien.niveau && lien.niveau !== niveau.id ? chargerNiveau(lien.niveau) : Promise.resolve();
    suite.then(() => { appliquerLien(); apresLien(); });
  });

  // ---------- Installer l'application ----------
  // Chrome et Edge (Android, ordinateur) proposent l'installation : on garde leur invitation pour notre bouton.
  // Safari (iPhone, iPad) ne le permet pas : on explique « Partager → Sur l'écran d'accueil ».
  let invitation = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    invitation = e;
    const bouton = ecran.querySelector("#installer");
    if (bouton) bouton.hidden = false;
  });
  window.addEventListener("appinstalled", () => { invitation = null; });
  function dejaInstallee() { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; }
  function surIPhone() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }

  // Samsung Internet : Google Play Protect y signale à tort ces applications comme dangereuses, on conseille donc Chrome
  function surSamsungInternet() { return /SamsungBrowser/.test(navigator.userAgent); }

  function installer() {
    if (invitation && !surSamsungInternet()) {
      invitation.prompt();
      invitation.userChoice.then(() => { invitation = null; accueil(); });
      return;
    }
    if (surSamsungInternet() && !dejaInstallee()) { installerAvecChrome(); return; }
    barreSeance.hidden = true;
    afficher(
      '<section class="a-propos"><h1>Installer MémoMaths</h1><div class="bloc">' +
      (dejaInstallee()
        ? "<p>MémoMaths est déjà installé sur cet appareil.</p>"
        : surIPhone()
          ? '<ol class="etapes"><li>Ouvre MémoMaths dans <strong>Safari</strong>.</li>' +
            "<li>Touche le bouton <strong>Partager</strong> (le carré avec une flèche vers le haut).</li>" +
            "<li>Choisis <strong>Sur l'écran d'accueil</strong>, puis <strong>Ajouter</strong>.</li></ol>"
          : '<ol class="etapes"><li>Ouvre le menu du navigateur (les trois points <strong>⋮</strong>, en haut à droite).</li>' +
            "<li>Choisis <strong>Installer l'application</strong> ou <strong>Ajouter à l'écran d'accueil</strong>.</li></ol>") +
      "<p>MémoMaths s'ouvre alors comme une application, et marche même sans internet.</p></div>" +
      '<div class="actions"><button class="bouton-lien" data-action="retour">Accueil</button></div></section>', "ecran-installer");
    surClic('[data-action="retour"]', accueil);
  }

  function installerAvecChrome() {
    const adresse = location.host + location.pathname;
    barreSeance.hidden = true;
    afficher(
      '<section class="a-propos"><h1>Installer MémoMaths</h1><div class="bloc">' +
      "<p>Avec ce navigateur (Samsung Internet), ton téléphone peut afficher une alerte « application dangereuse ». MémoMaths ne présente pas de danger : installe-le plutôt avec <strong>Chrome</strong>, sans désactiver aucune protection.</p>" +
      '<ol class="etapes"><li>Si tu as déjà des savoirs sus, sauvegarde ta progression : elle ne passe pas toute seule d\'un navigateur à l\'autre.</li>' +
      "<li>Ouvre MémoMaths dans Chrome.</li>" +
      "<li>Dans Chrome, touche le bouton <strong>Installer MémoMaths sur cet appareil</strong>, ou choisis <strong>Installer l'application</strong> dans le menu <strong>⋮</strong>.</li></ol>" +
      '<p class="adresse-site">Si le bouton ne marche pas, ouvre Chrome et écris cette adresse : <strong>' + adresse + "</strong></p>" +
      "<p>Tu peux aussi ne rien installer : MémoMaths marche très bien ici, dans le navigateur.</p></div>" +
      '<div class="actions"><a class="bouton-principal bouton-chrome" href="intent://' + adresse + "#Intent;scheme=" + location.protocol.replace(":", "") + ';package=com.android.chrome;end">Ouvrir dans Chrome</a>' +
      '<button class="bouton-secondaire" data-action="sauvegarde">Sauvegarder ma progression</button>' +
      '<button class="bouton-lien" data-action="retour">Accueil</button></div></section>', "ecran-installer");
    surClic('[data-action="sauvegarde"]', sauvegarde);
    surClic('[data-action="retour"]', accueil);
  }

  // ---------- Hors ligne ----------
  // Le service worker garde MémoMaths sur l'appareil (impossible quand la page est ouverte depuis un fichier).
  // Sur le serveur de test local, il est désactivé pour toujours voir la dernière version, sauf avec ?hors-ligne.
  const local = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  if ("serviceWorker" in navigator && location.protocol !== "file:" && (!local || location.search.includes("hors-ligne"))) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* MémoMaths marche quand même, en ligne */ });
  }

  // ---------- Démarrage ----------

  // Page rechargée pendant une séance : on repart de l'accueil sans revenir en arrière
  if (history.state && history.state.memo) history.replaceState(null, "");
  const premier = (lien && lien.niveau) || (joueur && (profils.reglages(joueur, "general") || {}).niveau) ||
    lireLocal(CLE_NIVEAU) || (Savoirs.catalogue.find((n) => n.parDefaut) || Savoirs.catalogue[0] || {}).id;
  const importAuDemarrage = lireLienImport();
  chargerNiveau(premier)
    .then(() => {
      appliquerLien();
      if (importAuDemarrage) ouvrirLienImport(importAuDemarrage);
      else apresLien();
    })
    .catch((err) => afficher('<section class="bloc"><h1>Oups</h1><p>' + m.echapper(err.message) + "</p></section>"));
})();
