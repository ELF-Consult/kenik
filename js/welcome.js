/* Korte proefrondes zonder sessie. Niets hiervan gaat naar de gezinsdata. */
(function (OK) {
  "use strict";
  const $ = id => document.getElementById(id);
  const dialog = $("welcome-dialog");
  const nav = $("welcome-nav");
  const toggle = $("nav-toggle");
  function menu(open) {
    nav.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
  }
  toggle.onclick = () => menu(!nav.classList.contains("open"));
  document.addEventListener("click", e => {
    if (!toggle.contains(e.target)) menu(false);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && nav.classList.contains("open")) { menu(false); toggle.focus(); }
  });

  function stopScan() {
    const video = $("land-video");
    if (video.srcObject) video.srcObject.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    $("btn-land-scan").textContent = "QR-code scannen";
    $("land-scan").classList.add("hidden");
  }
  OK.subjectIcon = m => m.id === "spelling" ? 5 : m.id.startsWith("frans") ? 2 : m.id.startsWith("engels") ? 3 :
    m.group === "Rekenen" ? 0 : m.group === "Wereldoriëntatie" ? 4 : 1;
  OK.stopScan = stopScan;
  dialog.onclose = stopScan;
  $("dismiss").onclick = () => dialog.close();
  document.querySelectorAll("[data-panel]").forEach(b => {
    b.onclick = () => OK.renderLanding("land-" + b.dataset.panel);
  });
  function subjects() {
    dialog.close();
    $("vakken").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    document.querySelector("[data-trial]").focus({ preventScroll: true });
  }
  document.querySelectorAll("[data-subjects]").forEach(b => b.onclick = subjects);

  OK.welcomePanel = function (part) {
    stopScan();
    menu(false);
    if (!part) { dialog.close(); return; }
    dialog.querySelectorAll(":scope > .stack").forEach(box => box.classList.toggle("hidden", box.id !== part));
    const local = OK.backend.mode === "local";
    if (local) $("email-info").textContent = "Testmodus in deze browser. Je krijgt geen e-mail.";
    if (local && document.body.hasAttribute("data-preview")) {
      $("email-info").textContent = "Probeer Kenik met een fictieve naam. Je gegevens blijven in deze browser. Je krijgt geen e-mail.";
      $("land-email").value = "demo@example.com";
      $("land-email").parentElement.classList.add("hidden");
      $("btn-land-login").textContent = "Probeer als ouder";
      $("code-info").textContent = "Gebruik een code die je in deze browser als ouder hebt aangemaakt. Of probeer een vak zonder code.";
    }
    $("btn-land-scan").classList.toggle("hidden", local || !("BarcodeDetector" in window && navigator.mediaDevices));
    if (!dialog.open) dialog.showModal();
    const title = $(part).querySelector("h2");
    title.id = part + "-title";
    dialog.setAttribute("aria-labelledby", title.id);
    title.tabIndex = -1;
    const field = $(part).querySelector("input");
    (field && field.offsetWidth ? field : title).focus();
    dialog.scrollTop = 0;
  };

  // Het eerste antwoord is juist. Schud de volgorde voor elke vraag.
  const rounds = [
    [["Hoeveel is 7 × 6?", "42", "36", "48"], ["Hoeveel is 81 : 9?", "9", "8", "7"], ["Wat is de helft van 54?", "27", "24", "26"]],
    [["Wat is het meervoud van ‘kind’?", "kinderen", "kinden", "kinds"], ["Wat is het werkwoord in ‘De vos leest een boek’?", "leest", "vos", "boek"], ["Wat is het tegengestelde van ‘breed’?", "smal", "kort", "hoog"]],
    [["Hoe zeg je ‘hallo’ in het Frans?", "Bonjour", "Merci", "Au revoir"], ["Wat betekent ‘un livre’?", "een boek", "een pen", "een tafel"], ["Vul aan. Je … un garçon.", "suis", "es", "est"]],
    [["Wat betekent ‘fox’?", "vos", "wolf", "hond"], ["Hoe zeg je ‘blauw’ in het Engels?", "blue", "green", "red"], ["Vul aan. She … a book.", "reads", "read", "reading"]],
    [["Wat is de hoofdstad van België?", "Brussel", "Antwerpen", "Gent"], ["Waar komt de zon op?", "in het oosten", "in het westen", "in het noorden"], ["Welke zee ligt aan de Belgische kust?", "Noordzee", "Oostzee", "Middellandse Zee"]],
    [["Welk woord is juist geschreven?", "fiets", "viets", "fieds"], ["Vul aan. De hond … in de tuin.", "speelt", "speeld", "speeldt"], ["Welke zin klopt?", "Hij wordt tien.", "Hij word tien.", "Hij wort tien."]]
  ];
  document.querySelectorAll("[data-trial]").forEach(tile => tile.onclick = () => {
    const questions = rounds[tile.dataset.trial];
    const box = $("land-trial");
    let index = 0, score = 0;
    function draw() {
      const done = index === questions.length;
      box.innerHTML = '<div class="row"><img alt="" width="44" height="44"><strong></strong></div><div class="bar"><i></i></div><h2></h2>';
      box.querySelector("img").src = tile.querySelector("img").src;
      box.querySelector("strong").textContent = tile.textContent + (done ? "" : " · Vraag " + (index + 1) + " van 3");
      box.querySelector("i").style.width = (done ? 100 : index * 100 / 3) + "%";
      const title = box.querySelector("h2");
      function action(label, fn, cls) {
        const button = document.createElement("button");
        button.className = cls || "btn";
        button.textContent = label;
        button.onclick = fn;
        box.appendChild(button);
        return button;
      }
      if (done) {
        title.textContent = score + " van de 3 juist!";
        action("Nog eens oefenen", () => tile.click());
        action("Ander vak kiezen", subjects, "btn ghost");
        action("Verder met mijn code", () => OK.renderLanding("land-child"), "linklike");
      } else {
        const [question, answer, ...rest] = questions[index];
        title.textContent = question;
        rest.splice(Math.floor(Math.random() * 3), 0, answer);
        const buttons = rest.map(value => action(value, () => {
          const correct = value === answer;
          if (correct) score++;
          buttons.forEach(b => {
            b.disabled = true;
            if (b.textContent === answer) b.classList.add("right");
            else if (b.textContent === value) b.classList.add("wrong");
          });
          index++;
          box.querySelector("i").style.width = index * 100 / 3 + "%";
          status.textContent = correct ? "Helemaal juist!" : "Het juiste antwoord is " + answer + (answer.endsWith(".") ? "" : ".");
          action(index < 3 ? "Volgende vraag" : "Bekijk je score", draw).focus();
        }, "btn ghost"));
        const status = document.createElement("p");
        status.setAttribute("role", "status");
        box.appendChild(status);
      }
      OK.renderLanding("land-trial");
    }
    draw();
  });
})(window.OK);
