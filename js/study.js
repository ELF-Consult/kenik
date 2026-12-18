/* Overzicht en planning worden telkens uit de opdrachten en oefenbeurten afgeleid. */
(function (OK) {
  "use strict";
  // Zelfde vakvolgorde als de zes proefrondes op de startpagina.
  const subjectNames = ["Rekenen", "Nederlands", "Frans", "Engels", "Wereldoriëntatie", "Spelling"];
  const names = new Map(subjectNames.map((name, i) => [name, i]));
  names.set("Wiskunde", 0);
  for (const name of ["Aardrijkskunde", "Geschiedenis", "Wetenschappen"]) names.set(name, 4);
  OK.subjectIcon = function (m, cfg, child) {
    if (!m) return null;
    if (m.id === "spelling") return 5;
    if (m.id.startsWith("frans")) return 2;
    if (m.id.startsWith("engels")) return 3;
    if (m.id === "lijsten" && child) {
      const lists = OK.listsFor(child, cfg);
      const ids = new Set(lists.map(l => names.get(l.subject)));
      return ids.size === 1 ? [...ids][0] ?? null : null;
    }
    if (m.id === "toets") {
      const lang = OK.toetsById(cfg?.toets)?.lang;
      return ({nl:1,fr:2,en:3})[lang] ?? null;
    }
    return names.get(m.group) ?? null;
  };
  OK.subjectArt = id => id == null ? "assets/oefenen.webp" : "assets/schets-" + id + ".webp";
  OK.tint = (node,id) => {
    if (id == null) delete node.dataset.subject;
    else node.dataset.subject = id;
  };
  OK.moduleArt = function (id) {
    const img = new Image(60,50);
    img.alt = "";
    img.src = OK.subjectArt(id);
    return img;
  };
  const make = (tag, cls, label) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (label != null) node.textContent = label;
    return node;
  };
  const button = (label, cls, run) => {
    const b = make("button", cls, label);
    b.type = "button"; b.onclick = run;
    return b;
  };
  const dateLabel = d => d.toLocaleDateString("nl-BE", { weekday: "long", day: "numeric", month: "short" });
  const calendar = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  const fullDate = day => new Date(day + "T12:00:00");
  const sessions = c => (OK.state().sessions || []).filter(r => r.child === c.id && r.n);
  const score = data => data.n ? Math.round(100 * data.ok / data.n) + "%" : "–";
  OK.week = function (c) {
    const today = calendar(new Date());
    const report = { n: 0, ok: 0, rounds: 0, subjects: new Map(), days: Array(7).fill(0) };
    for (const r of sessions(c)) {
      const ago = today - calendar(new Date(r.d));
      if (!(ago >= 0 && ago < 7)) continue;
      report.days[6 - ago] += r.n;
      report.n += r.n; report.ok += r.ok; report.rounds++;
      const subject = r.subject ?? OK.subjectIcon(OK.modules[r.module]);
      const key = r.module + "/" + subject;
      const part = report.subjects.get(key) || { module: r.module, subject, ok: 0, n: 0 };
      part.n += r.n; part.ok += r.ok;
      report.subjects.set(key, part);
    }
    return report;
  };

  OK.weekPanel = function (c, compact, onChoose) {
    const data = OK.week(c);
    const panel = make("div", "week-panel");
    const stats = make("div", "week-stats");
    for (const [label, value] of [["Rondes", data.rounds], ["Vragen", data.n], ["Meteen juist", score(data)]]) {
      const cell = make("div");
      cell.append(make("strong", "", value), make("span", "", label));
      stats.appendChild(cell);
    }
    panel.append(make("h3", "", "Laatste 7 dagen"), stats);
    if (!data.n) {
      panel.append(make("p", "muted", "Na de eerste oefenbeurt zie je hier hoe het gaat."));
      return panel;
    }
    if (compact) return panel;
    const subjects = Array.from(data.subjects.values()).sort((a,b) => a.ok/a.n - b.ok/b.n);
    for (const part of subjects) {
      const row = make("div", "subject-score");
      OK.tint(row,part.subject);
      const title = part.module === "lijsten" && part.subject != null ? subjectNames[part.subject] + " · Lijsten" : OK.modules[part.module]?.name || part.module;
      const gauge = make("progress");
      gauge.max = part.n; gauge.value = part.ok;
      gauge.setAttribute("aria-label", title + " meteen juist");
      const heading = make("strong", "subject-name", title);
      if (part.subject != null) heading.prepend(OK.moduleArt(part.subject));
      row.append(heading, gauge, make("span", "", part.ok + " van " + part.n));
      panel.appendChild(row);
    }
    const focus = subjects.find(x => x.ok < x.n && c.modules[x.module] && OK.modules[x.module]?.generator && !OK.modules[x.module].hidden && OK.moduleAvailable(OK.modules[x.module]));
    if (focus) {
      const name = OK.modules[focus.module].name;
      const idea = make("div", "focus-idea");
      const count = focus.n - focus.ok;
      idea.append(make("strong", "", "Nog eens oefenen · " + name),
        make("p", "", c.name + " had bij " + count + (count === 1 ? " vraag" : " vragen") + " meer dan één poging nodig of gaf geen juist antwoord."),
        button("Oefening voorbereiden", "btn", () => onChoose(focus.module)));
      panel.appendChild(idea);
    }
    return panel;
  };

  OK.studyPlan = function (task, c) {
    if (!task.due) return [];
    const due = fullDate(task.due);
    const days = calendar(due) - calendar(new Date());
    if (!Number.isFinite(days)) return [];
    const p = OK.taskProgress(task, c.id);
    const steps = [];
    if (days < 0) return ["Nog open sinds " + dateLabel(due)];
    if (days > 1 && task.mode !== "test") {
      const count = p ? Math.ceil(Math.max(0, p.total - p.known) / days) : 0;
      steps.push(count ? "Vandaag · Leer minstens " + count + (count === 1 ? " woord of begrip" : " woorden of begrippen") : "Vandaag · Start met een oefenronde");
    }
    if (days >= 1 && task.mode !== "test") {
      const repeat = new Date(due);
      repeat.setDate(due.getDate() - 1);
      steps.push((days === 1 ? "Vandaag" : dateLabel(repeat)) + " · Herhaal wat nog moeilijk is");
    }
    steps.push((days === 0 ? "Vandaag" : dateLabel(due)) + (task.mode === "test" ? " · Maak de toets" : " · Rond je opdracht af"));
    return steps;
  };
  OK.planPanel = (t,c) => {
    const plan = OK.studyPlan(t,c);
    const details = make("details","study-plan");
    if (plan.length) {
      details.appendChild(make("summary", "", "Oefenplan"));
      const list = make("ul");
      plan.forEach(x => list.appendChild(make("li", "", x)));
      details.appendChild(list);
    } else details.hidden = true;
    return details;
  };

  OK.renderAgenda = function (root, create) {
    root.replaceChildren();
    const head = make("div", "q-head");
    head.append(make("h2", "", "Planning"), button("Opdracht plannen", "btn", create));
    root.appendChild(head);
    const tasks = OK.state().tasks.filter(t => t.status === "open" && OK.modules[t.module])
      .sort((a,b) => (a.due || "9").localeCompare(b.due || "9"));
    let prev, n = 0;
    for (const t of tasks) {
      const kids = OK.state().children.filter(c => t.child === "all" || t.child === c.id);
      if (!kids.length) continue;
      const label = t.due ? dateLabel(fullDate(t.due)) : "Zonder einddatum";
      if (label !== prev) root.appendChild(make("h3","day-label", label));
      prev = label;
      for (const c of kids) {
        const row = make("div","card agenda-row");
        OK.tint(row, OK.subjectIcon(OK.modules[t.module], t.config, c));
        const meta = make("div","stack");
        const p = OK.taskProgress(t,c.id);
        meta.append(make("strong", "", OK.taskTitle(t)), make("span","muted small",
          c.name + " · " + (p ? p.known + " van " + p.total + " gekend" : t.count + " vragen")));
        row.append(meta, OK.planPanel(t, c));
        root.appendChild(row);
        n++;
      }
    }
    if (!n) root.appendChild(make("p","card muted","Er staan geen opdrachten open. Kies een oefening en voeg eventueel een einddatum toe."));
  };

  OK.studyHeader = function (c, tasks, start) {
    const root = document.getElementById("study-header");
    root.replaceChildren();
    const young = c.grade <= 2;
    const done = OK.todayCount(c.id), goal = OK.state().settings.goal;
    const label = make("div","study-greeting");
    label.append(make("span", "day-label", dateLabel(new Date())), make("h1", "", "Dag " + c.name + "!"));
    if (young) {
      const art = new Image(132,132); art.alt = ""; art.src = "assets/vos-schets.webp";
      label.appendChild(art);
    }
    if (goal > 0) {
      const track = make("progress");
      track.max = goal; track.value = Math.min(goal, done); track.setAttribute("aria-label","Dagdoel");
      label.append(make("span", "muted", (done >= goal ? "Dagdoel bereikt" : "Dagdoel") + " · " + done + " van " + goal + " juist"), track);
    }
    root.appendChild(label);
    if (!young) {
      const report = OK.week(c);
      const chart = make("div","week-days");
      chart.setAttribute("aria-label", "Oefenvragen per dag");
      const max = Math.max(1,...report.days);
      report.days.forEach((value,i) => {
        const day = new Date(); day.setDate(day.getDate() + i - 6);
        const bar = make("div");
        const fill = make("i");
        fill.style.height = 4 + 39 * value / max + "px";
        bar.title = dateLabel(day) + " · " + value + " vragen";
        bar.append(make("b", "", value || "–"), fill, make("span", "", ["zo","ma","di","wo","do","vr","za"][day.getDay()]));
        chart.appendChild(bar);
      });
      const block = make("div","activity");
      block.append(make("strong","","Vragen per dag"),chart);
      root.appendChild(block);
    }
    const hero = document.getElementById("todo-hero");
    if (tasks.length) {
      if (young) return;
      const details = OK.planPanel(tasks[0],c);
      if (tasks[0].due) hero.appendChild(details);
    } else {
      hero.replaceChildren();
      const last = sessions(c).find(x => c.modules[x.module] && OK.modules[x.module]?.generator && OK.moduleAvailable(OK.modules[x.module]) && !OK.modules[x.module].hidden);
      if (last) {
        hero.append(make("div", "", "Verder oefenen · " + OK.modules[last.module].name), button("Korte ronde", "btn", () => start(last.module)));
      }
      hero.classList.toggle("hidden", !last);
    }
  };
})(window.OK);
