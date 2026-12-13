/* Kenik - content/toets.js
   Toets op maat: Kenik leest foto's van een heel hoofdstuk en maakt er één toets van, in delen
   (woordenschat, werkwoorden, grammatica, ...). Vaste antwoorden verbetert Kenik zelf; open zinnen (kind "sentence")
   gaan naar de AI, die juist / bijna / fout zegt met één regel uitleg.
   Opslag: S.toetsen = [{ id, name, child, lang, created, items: [{ part, kind, q, a, alts?, hint?, note? }] }] */
(function (OK) {
  "use strict";
  OK.registerModule({
    id: "toets", order: 11, name: "Toets op maat", group: "Talen en kennis", generator: false, hidden: true, ordered: true,
    schema: [],
    describe: cfg => { const t = OK.toetsById(cfg && cfg.toets); if (!t) return "toets verwijderd"; const parts = [...new Set(t.items.map(i => i.part))]; return `${t.name}: ${parts.map(p => p.toLowerCase()).join(", ")}`; },
    pool(cfg) {
      const t = OK.toetsById(cfg && cfg.toets); if (!t) return [];
      return t.items.map((it, i) => ({
        key: `t|${t.id}|${i}`, module: "toets", kind: it.kind === "sentence" ? "sentence" : "text", lang: it.lang || t.lang || "fr",
        prompt: { meta: `${it.part} · ${t.name}`, main: it.q }, answer: it.a, alts: Array.isArray(it.alts) ? it.alts : [], hint: it.hint || "", explain: it.note || "", part: it.part, toets: t.id
      }));
    }
  });
  OK.toetsById = id => (OK.state().toetsen || []).find(t => t.id === id);
  OK.toetsFor = child => (OK.state().toetsen || []).filter(t => !child || t.child === child.id);

  /* Prompt: van foto's van een heel hoofdstuk één toets maken. */
  OK.toetsPrompt = function (grade) {
    return `Dit zijn foto's van alle bladzijden van een hoofdstuk uit een schoolboek of werkboek (lagere school, Vlaanderen${grade ? ", " + grade + "e leerjaar" : ""}). De leerling moet dit hoofdstuk kennen voor een toets. Maak op basis van deze foto's één oefentoets die de hele leerstof dekt.

Regels:
- Gebruik alleen wat op de foto's staat (woordenlijst, vervoegingstabellen, grammatica-kaders, voorbeeldzinnen, invuloefeningen). Verzin geen andere leerstof. Handgeschreven antwoorden van de leerling zijn een aanwijzing voor wat geoefend werd, maar kunnen fout zijn: baseer het juiste antwoord op het boek en op de taalregels.
- Verdeel de toets in delen met een korte naam, bv. "Woordenschat", "Werkwoorden", "Bijvoeglijke naamwoorden", "Vraagwoorden". Enkel delen waar echt leerstof voor is.
- 20 tot 30 vragen in totaal, verdeeld over de delen naar hun gewicht. Varieer: niet alleen vertalen.
- Elke vraag heeft "q" (de vraag, in het Nederlands, kort en duidelijk voor een kind; een invulzin schrijf je met ___ en zet het te vervoegen werkwoord tussen haakjes), "a" (het juiste antwoord) en "kind":
  * "text": één woord of een korte vaste uitdrukking met precies één juist antwoord: vertalingen (met lidwoord), een werkwoordsvorm in een invulzin, een vraagwoord. Meerdere juiste vormen zet je in "alts" (lijst).
  * "sentence": een hele zin waar meer dan één juiste formulering mogelijk is (zin met bijvoeglijk naamwoord, een vraag stellen, een zin met de juiste accord). Kenik laat die door een AI verbeteren. Zet in "note" de regel die hier speelt, in één zin in het Nederlands (bv. "lunettes is vrouwelijk meervoud: vieilles, en het bijvoeglijk naamwoord staat vooraan").
- Grammaticakaders en herhalingskaders ("un petit rappel", regels over bijvoeglijke naamwoorden, vraagzinnen, lidwoorden, ...) zijn leerstof: maak voor elke regel in zo'n kader minstens één gerichte vraag die precies die regel test (bv. des wordt de voor een bijvoeglijk naamwoord in het meervoud: "Vul in: Ce sont ___ grandes mains. (des of de)" → "de"; de plaats van het bijvoeglijk naamwoord; de vrouwelijke of meervoudsvorm). Zet de regel in "note".
- Sla luister-, spreek-, teken- en zingoefeningen over, en ook uitspraakkaders (tweeklanken), tenzij er woorden in staan die te kennen zijn.
- Vertaalvragen bij een vreemde taal: Nederlands in "q", de vreemde taal in "a" (met lidwoord bij zelfstandige naamwoorden). Woorden die in het boek gemarkeerd zijn (kruisje, markeerstift) zijn extra belangrijk; neem ze zeker op.
- "hint" (optioneel): een korte tip die het antwoord niet verraadt.

Antwoord uitsluitend met JSON, zonder uitleg:
{"title": "korte titel, bv. Frans M15: le corps", "lang": "fr|en|nl", "parts": [{"name": "Woordenschat", "items": [{"kind": "text", "q": "een arm", "a": "un bras"}, {"kind": "text", "q": "Nous ___ la musique. (entendre)", "a": "entendons", "hint": "nous-vorm van een werkwoord op -re"}]}, {"name": "Bijvoeglijke naamwoorden", "items": [{"kind": "sentence", "q": "Maak een zin met: bril / oud (zoals: baby / mooi → C'est un joli bébé)", "a": "Ce sont de vieilles lunettes.", "note": "lunettes is vrouwelijk meervoud (vieilles); des wordt de voor een bijvoeglijk naamwoord."}]}]}`;
  };
})(window.OK);
