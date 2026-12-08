// The page draws what the core returns and decides nothing.
//
// The core describes the screen (its panels, their buttons, any picture as
// shapes with positions, and the glossary's definitions), and this file
// builds the DOM from that description without knowing what a panel means.
// Every button sends its action name and value back through `act`, the
// core's one door. A picture's shapes keep their ids from one call to the
// next, so a shape the core moves glides there (CSS does the gliding).
import init, { start, act } from "./pkg/tool_shim.js?v=bab961047485";

const el = (id) => document.getElementById(id);
const SVG = "http://www.w3.org/2000/svg";
const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined && text !== "") node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

let state = null;
let glossary = "";
let hints = [];
let timer = null;
let lastHash = null;

function call(fn, ...args) {
  return JSON.parse(fn(...args));
}

function run(name, value) {
  draw(call(act, JSON.stringify(state), glossary, name, value));
}

// A heading or button whose text is a glossary term shows the definition.
function mark(node) {
  const hint = hints.find((h) => h.term === node.textContent);
  if (hint) {
    node.dataset.term = hint.term;
    node.title = hint.definition;
  }
}

function button(a) {
  const b = make("button", undefined, a.tone ? "tone-" + a.tone : "");
  b.type = "button";
  b.append(make("span", a.label, "label"));
  if (a.detail) b.append(make("span", a.detail, "detail"));
  b.disabled = !a.enabled;
  if (a.tone === "current") b.setAttribute("aria-current", "true");
  b.dataset.key = a.name + "|" + a.value;
  b.addEventListener("click", () => run(a.name, a.value));
  return b;
}

function actions(list) {
  const box = make("div", undefined, "actions");
  list.forEach((a) => box.append(button(a)));
  return box;
}

// One shape: a group placed at (x, y), with the drawing inside it.
function place(g, x, y) {
  g.style.transform = `translate(${x}px, ${y}px)`;
}

function shape(svg, s) {
  let g = svg.querySelector(`[data-id="${s.id}"]`);
  const fresh = !g;
  if (fresh) {
    g = document.createElementNS(SVG, "g");
    g.dataset.id = s.id;
    const kinds = { rect: "rect", circle: "circle", text: "text", line: "line", path: "path" };
    g.append(document.createElementNS(SVG, kinds[s.kind] || "g"));
    if (s.from) place(g, s.from[0], s.from[1]);
    else place(g, s.x, s.y);
    g.classList.add("enter");
    svg.append(g);
    g.getBoundingClientRect();
  }
  const child = g.firstChild;
  if (s.kind === "rect") {
    child.setAttribute("width", s.w);
    child.setAttribute("height", s.h);
  } else if (s.kind === "circle") {
    child.setAttribute("r", s.w);
  } else if (s.kind === "text") {
    child.setAttribute("font-size", s.h);
    child.setAttribute("text-anchor", "middle");
    child.textContent = s.text;
  } else if (s.kind === "line") {
    child.setAttribute("x2", s.w);
    child.setAttribute("y2", s.h);
  } else if (s.kind === "path") {
    child.setAttribute("d", s.d);
  }
  child.setAttribute("fill", s.fill || "none");
  child.setAttribute("stroke", s.stroke || "none");
  place(g, s.x, s.y);
  if (fresh) requestAnimationFrame(() => g.classList.remove("enter"));
}

function scene(sc, old) {
  const svg = old && old.dataset.scene === sc.id ? old : document.createElementNS(SVG, "svg");
  svg.dataset.scene = sc.id;
  svg.setAttribute("viewBox", `0 0 ${sc.width} ${sc.height}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", sc.title + ". " + sc.desc);
  const shapes = sc.steps[0].shapes;
  const keep = new Set(shapes.map((s) => s.id));
  [...svg.children].forEach((g) => {
    if (!keep.has(g.dataset.id)) g.remove();
  });
  shapes.forEach((s) => shape(svg, s));
  return svg;
}

function input(i) {
  const form = make("form", undefined, "say");
  const box = make("textarea");
  box.id = "say-" + i.name.replace(".", "-");
  box.placeholder = i.placeholder;
  box.setAttribute("aria-label", i.label);
  box.rows = "2";
  const send = () => {
    const text = box.value;
    run(i.name, text);
    const again = el(box.id);
    if (again) again.focus();
  };
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });
  const go = make("button", i.submit, "submit");
  go.type = "submit";
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    send();
  });
  form.append(box, go);
  return form;
}

function items(list, ordered) {
  const box = make(ordered ? "ol" : "ul", undefined, "items");
  list.forEach((it) => {
    const li = make("li", undefined, it.tone ? "tone-" + it.tone : "");
    if (it.tone === "current") li.setAttribute("aria-current", "step");
    if (it.label) li.append(make("strong", it.label, "who"));
    if (it.text) li.append(make("p", it.text));
    if (it.actions && it.actions.length) li.append(actions(it.actions));
    box.append(li);
  });
  return box;
}

function panel(p, oldScenes) {
  const box = make("section", undefined, "panel kind-" + p.kind);
  box.id = p.id;
  if (p.heading) box.append(make("h2", p.heading));
  if (p.label) box.append(make("p", p.label, "label"));
  if (p.scene) box.append(scene(p.scene, oldScenes.get(p.scene.id)));
  if (p.text) box.append(make("p", p.text, p.scene ? "words" : "text"));
  if (p.note) box.append(make("p", p.note, "note"));
  if (p.items && p.items.length) box.append(items(p.items, p.kind === "steps"));
  if (p.input) box.append(input(p.input));
  if (p.actions && p.actions.length) box.append(actions(p.actions));
  if (p.scene || p.kind === "chat") box.setAttribute("aria-live", "polite");
  return box;
}

function save(d) {
  const url = URL.createObjectURL(new Blob([d.text], { type: "text/plain" }));
  const a = make("a");
  a.href = url;
  a.download = d.name;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function draw(result) {
  if (result.error) {
    el("message").textContent = result.error;
    return;
  }
  const ui = result.ok;
  const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
  const sameScreen = document.body.dataset.screen === ui.screen;
  state = ui.state;
  hints = ui.hints;
  document.title = ui.title;
  el("title").textContent = ui.title;
  const oldScenes = new Map();
  document.querySelectorAll("#panels svg[data-scene]").forEach((s) => oldScenes.set(s.dataset.scene, s));
  el("panels").replaceChildren(...ui.panels.map((p) => panel(p, oldScenes)));
  document.querySelectorAll("#panels h2, #panels button .label, #panels strong").forEach(mark);
  el("message").textContent = "";
  document.body.dataset.screen = ui.screen;
  if (focused) {
    const again = [...document.querySelectorAll("#panels button")].find((b) => b.dataset.key === focused);
    if (again && !again.disabled) again.focus();
  }
  const chat = document.querySelector("#chat .items");
  if (chat && chat.lastElementChild) chat.lastElementChild.scrollIntoView({ block: "nearest" });
  if (!sameScreen) window.scrollTo(0, 0);
  if (ui.download) save(ui.download);
  clearTimeout(timer);
  if (ui.tick > 0) timer = setTimeout(() => run("watch.tick", ""), ui.tick);
  if (ui.hash !== lastHash) {
    const here = location.hash.replace("#", "");
    if (here !== ui.hash) {
      if (sameScreen || lastHash === null) history.replaceState(null, "", "#" + ui.hash);
      else history.pushState(null, "", "#" + ui.hash);
    }
    lastHash = ui.hash;
  }
}

async function main() {
  await init();
  const files = await Promise.all([
    fetch("data/strings.json?v=bab961047485"),
    fetch("data/team.json?v=bab961047485"),
    fetch("data/problems.json?v=bab961047485"),
    fetch("data/lines.json?v=bab961047485"),
    fetch("data/strategies.json?v=bab961047485"),
    fetch("data/kidwords.json?v=bab961047485"),
    fetch("data/cards.json?v=bab961047485"),
    fetch("data/stage.json?v=bab961047485"),
    fetch("data/palette.json?v=bab961047485"),
    fetch("data/anim.json?v=bab961047485"),
    fetch("data/kidqa.json?v=bab961047485"),
    fetch("data/grownups.json?v=bab961047485"),
    fetch("data/glossary.md?v=bab961047485"),
  ]);
  const [strings, team, problems, lines, strategies, kidwords, cards, stage, palette, anim, kidqa, grownups, gloss] =
    await Promise.all(files.map((r) => r.text()));
  glossary = gloss;
  const asked = location.hash.replace("#", "");
  const bundle = { strings, team, problems, lines, strategies, kidwords, cards, stage, palette, anim, kidqa, grownups };
  draw(call(start, JSON.stringify(bundle), glossary));
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) run("motion.reduce", "true");
  if (asked) run("route", asked);
  const follow = () => {
    const h = location.hash.replace("#", "");
    if (h !== lastHash) run("route", h);
  };
  window.addEventListener("hashchange", follow);
  window.addEventListener("popstate", follow);
  document.body.dataset.ready = "true";
}

main();
