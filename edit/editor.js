/* The editing page.

   `page` is the real index.html and `places` is the real list from js/places.js.
   What you see on the left is a copy of the page. Every change is made to the
   real one, and the copy is drawn again from it. */

import * as github from "./github.js";
import { prepare, shareImage, ending } from "./photos.js";
import { readPage, writePage, readPlaces, writePlaces } from "./files.js";

const $ = (selector) => document.querySelector(selector);
const frame = $("iframe");
const panel = $(".panel");
const fileInput = $("#file");

const PAGE_FILE = "index.html";
const PLACES_FILE = "js/places.js";
const WORDS = "h1, h2, h3, h4, .intro, figcaption, .about-text p, .footer p";
const HERO = ".hero-photo";

let opened;                       // the version on GitHub these edits started from
let page;
let places;
let original;                     // page and places before any edits
let cities = [];
let chosen = null;                // the photo being edited, in `page`
let publishing = false;
let photoNumber = 0;

const history = [];               // earlier states, for Undo
const newPhotos = new Map();      // path -> { blob, url, width, height }
const realNode = new WeakMap();   // copy on the left -> the same thing in `page`


/* Starting up */

$("#make-key").href = github.keyPage;
$("#repository").textContent = github.REPOSITORY;

$(".sign-in form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.target.querySelector("button");
  const error = event.target.querySelector(".error");
  error.textContent = "";
  button.disabled = true;
  try {
    await github.useKey($("#key").value, $("#remember").checked);
    $("#key").value = "";
    await start();
  } catch (problem) {
    error.textContent = problem.message;
  }
  button.disabled = false;
});

if (github.hasKey()) start();
else askForKey();

function askForKey(message = "") {
  $(".sign-in").hidden = false;
  $(".work").hidden = true;
  $(".sign-in .error").textContent = message;
}

async function start() {
  $(".sign-in").hidden = true;
  say("Opening your site…");
  try {
    opened = await github.load([PAGE_FILE, PLACES_FILE]);
    page = readPage(opened.texts[0]);
    places = readPlaces(opened.texts[1]);
    cities = await (await fetch("cities.json")).json();
    original = state();
  } catch (problem) {
    say("");
    if ([401, 403, 404].includes(problem.status)) {
      github.forgetKey();
      askForKey(problem.message);
    } else {
      say(problem.message, true);
    }
    return;
  }
  $(".work").hidden = false;
  if (frame.contentDocument.readyState !== "complete" || !frame.contentDocument.querySelector("base")) {
    await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  }
  watchPage(frame.contentDocument);
  draw();
  showHome();
  update();
}


/* Keeping track of changes */

const state = () => ({ page: page.documentElement.outerHTML, places: JSON.stringify(places) });

const isChanged = () => {
  const now = state();
  return now.page !== original.page || now.places !== original.places;
};

/* Call before each change. */
function remember() {
  history.push(state());
}

function changed() {
  draw();
  update();
}

function update() {
  const waiting = Boolean(page) && isChanged();
  $("#undo").disabled = publishing || !history.length;
  $("#publish").disabled = publishing || !waiting;
  if (!publishing) say(waiting ? "You have changes that aren't published yet." : "Click a photo or any words to change them.");
}

function say(message, isError = false) {
  const status = $(".status");
  status.textContent = message;
  status.classList.toggle("error", isError);
}

$("#undo").addEventListener("click", () => {
  const before = history.pop();
  if (!before) return;
  page = readPage("<!doctype html>" + before.page);
  places = JSON.parse(before.places);
  showHome();
  changed();
});

window.addEventListener("beforeunload", (event) => {
  if (page && isChanged()) event.preventDefault();
});


/* Drawing the copy on the left */

function draw() {
  const copy = page.body.cloneNode(true);
  const from = page.body.querySelectorAll("*");
  copy.querySelectorAll("*").forEach((node, i) => realNode.set(node, from[i]));

  copy.querySelectorAll("script, dialog, .skip-link, source").forEach((node) => node.remove());
  copy.querySelectorAll("img").forEach((img) => {
    const waiting = newPhotos.get(img.getAttribute("src"));
    if (waiting) img.src = waiting.url;
  });
  copy.querySelectorAll(WORDS).forEach((node) => {
    if (!node.children.length) node.contentEditable = "plaintext-only";
  });

  copy.querySelectorAll(".shoot, .group:not(.shoots), .section").forEach((node) => {
    if (node.matches(".section") && !node.querySelector(":scope > .row")) return;
    const buttons = [["add-photos", "Add photos"]];
    if (node.matches(".shoot, .group")) {
      buttons.push(["move-up", "Move up"], ["remove-block", node.matches(".shoot") ? "Delete this shoot" : "Delete this section"]);
    }
    node.append(tools(node, buttons));
  });
  copy.querySelectorAll(".shoots").forEach((node) => node.append(tools(node, [["add-shoot", "Add a shoot"]])));
  copy.querySelectorAll("#people").forEach((node) => node.append(tools(node, [["add-group", "Add a section, such as Weddings"]])));
  copy.querySelectorAll(".places").forEach((node) => node.append(tools(node, [["places", "Change the places"]])));
  copy.querySelectorAll(".about-text").forEach((node) => node.append(tools(node, [["details", "Change email and Instagram"]])));
  copy.querySelectorAll(".hero").forEach((node) => node.append(tools(node, [["hero", "Change the top photo"]])));

  const list = copy.querySelector(".place-list");
  if (list) list.textContent = places.map((place) => place.name).join(", ");

  frame.contentDocument.body.replaceChildren(...copy.childNodes);
  highlight();
}

function tools(owner, buttons) {
  const box = document.createElement("div");
  box.className = "tools";
  buttons.forEach(([action, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = action;
    button.textContent = label;
    realNode.set(button, realNode.get(owner));
    box.append(button);
  });
  return box;
}

function highlight() {
  frame.contentDocument.querySelectorAll(".photo").forEach((node) => {
    node.classList.toggle("chosen", Boolean(chosen) && realNode.get(node) === chosen);
  });
}


/* Clicking and typing on the page */

function watchPage(view) {
  view.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    const photo = event.target.closest(".photo");
    const link = event.target.closest("a");
    if (link) event.preventDefault();
    if (button) actions[button.dataset.action](realNode.get(button));
    else if (photo) showPhoto(realNode.get(photo));
    else if (link && link.closest(".menu")) view.querySelector(link.getAttribute("href"))?.scrollIntoView();
    else if (link && link.closest(".about")) showDetails();
    else if (event.target.matches(HERO)) showPhoto(page.querySelector(HERO));
  });

  let typingIn = null;
  view.addEventListener("focusin", () => { typingIn = null; });
  view.addEventListener("input", (event) => {
    const words = event.target.closest("[contenteditable]");
    if (!words) return;
    if (typingIn !== words) remember();
    typingIn = words;
    realNode.get(words).textContent = words.textContent.replace(/\s+/g, " ").trim();
    update();
  });
  view.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.closest("[contenteditable]")) {
      event.preventDefault();
      event.target.blur();
    }
  });

  // Dropping a photo from the computer onto one on the page replaces it.
  let over = null;
  const mark = (photo) => {
    over?.classList.remove("drop");
    over = photo;
    over?.classList.add("drop");
  };
  view.addEventListener("dragover", (event) => {
    event.preventDefault();
    mark(event.target.closest(".photo"));
  });
  view.addEventListener("dragleave", () => mark(null));
  view.addEventListener("drop", (event) => {
    event.preventDefault();
    const photo = event.target.closest(".photo") || (event.target.matches(HERO) && event.target);
    const file = event.dataTransfer.files[0];
    mark(null);
    if (photo && file) replacePhoto(realNode.get(photo), file);
  });
}

const actions = {
  "add-photos": async (block) => addPhotos(block, await chooseFiles(true)),
  "add-shoot": (group) => {
    remember();
    const shoot = make('<div class="shoot"><h4>New shoot</h4></div>');
    group.append(shoot);
    changed();
    editWords(shoot.querySelector("h4"));
  },
  "add-group": (section) => {
    remember();
    const group = make('<div class="group"><h3>New section</h3></div>');
    section.append(group);
    changed();
    editWords(group.querySelector("h3"));
  },
  "move-up": (block) => {
    const above = block.previousElementSibling;
    if (!above || !above.matches(".shoot, .group")) return;
    remember();
    above.before(block);
    changed();
  },
  "remove-block": (block) => {
    const count = block.querySelectorAll(".photo").length;
    const name = titleOf(block);
    if (count && !confirm(`Delete "${name}" and its ${count} photo${count === 1 ? "" : "s"}? You can still press Undo before you publish.`)) return;
    remember();
    block.remove();
    dropMissingFromPlaces();
    showHome();
    changed();
  },
  places: showPlaces,
  details: showDetails,
  hero: () => showPhoto(page.querySelector(HERO)),
};

/* Puts the cursor in words that were just added, with all of them selected. */
function editWords(real) {
  const view = frame.contentDocument;
  const words = [...view.querySelectorAll("[contenteditable]")].find((node) => realNode.get(node) === real);
  words.scrollIntoView({ block: "center" });
  words.focus();
  view.getSelection().selectAllChildren(words);
}

function make(html) {
  const template = page.createElement("template");
  template.innerHTML = html;
  return page.adoptNode(template.content.firstElementChild);
}


/* Photos */

const itemOf = (photo) => photo.closest("figure") || photo;
const pathOf = (photo) => photo.querySelector("img").getAttribute("src");
const fileName = (path) => path.replace("images/", "");
const previewOf = (path) => newPhotos.get(path)?.url || "/" + path;

function titleOf(node) {
  const block = node.closest(".shoot, .group, .section");
  const title = block && block.querySelector("h4, h3, h2");
  return title ? title.textContent.trim() : "";
}

function chooseFiles(several) {
  return new Promise((resolve) => {
    fileInput.multiple = several;
    fileInput.value = "";
    fileInput.onchange = () => resolve([...fileInput.files]);
    fileInput.click();
  });
}

async function takeIn(file, longSide) {
  say("Getting your photo ready…");
  try {
    const photo = await prepare(file, longSide);
    photoNumber += 1;
    const path = `images/new-${photoNumber}.${ending(photo.blob)}`;
    newPhotos.set(path, { ...photo, url: URL.createObjectURL(photo.blob) });
    return { path, ...photo };
  } catch (problem) {
    say(problem.message, true);
    return null;
  }
}

function setPhoto(photo, { path, width, height }) {
  const img = photo.querySelector("img");
  photo.setAttribute("href", path);
  img.setAttribute("src", path);
  img.setAttribute("width", width);
  img.setAttribute("height", height);
  itemOf(photo).style.setProperty("--ratio", (width / height).toFixed(3));

  // "small" protects small photos from being stretched. Large ones don't need it.
  const row = photo.closest(".row.small");
  if (row && [...row.querySelectorAll("img")].every((each) => Number(each.getAttribute("width")) >= 1000)) {
    row.classList.remove("small");
  }
}

async function addPhotos(block, files) {
  const taken = [];
  for (const file of files) {
    const photo = await takeIn(file);
    if (photo) taken.push(photo);
  }
  if (!taken.length) return;
  remember();
  let last;
  for (const photo of taken) {
    const link = '<a class="photo"><img alt="" loading="lazy"></a>';
    const item = make(block.matches(".shoot") ? link : `<figure>${link}<figcaption></figcaption></figure>`);
    last = item.matches(".photo") ? item : item.querySelector(".photo");
    rowWithSpace(block, photo.width / photo.height).append(item);
    setPhoto(last, photo);
  }
  changed();
  showPhoto(last);
}

/* The last row if there is space in it, otherwise a new row. */
function rowWithSpace(block, ratio) {
  const rows = block.querySelectorAll(":scope > .row");
  const row = rows[rows.length - 1];
  if (row) {
    const used = [...row.children].reduce((sum, item) => sum + (parseFloat(item.style.getPropertyValue("--ratio")) || 1), 0);
    if (used + ratio < 3.2) return row;
  }
  const next = make('<div class="row"></div>');
  if (row) row.after(next);
  else block.append(next);
  return next;
}

async function replacePhoto(photo, file) {
  if (!file) return;
  if (photo.matches(HERO)) return replaceHero(photo, file);
  const taken = await takeIn(file);
  if (!taken) return;
  remember();
  const before = fileName(pathOf(photo));
  setPhoto(photo, taken);
  photo.querySelector("img").setAttribute("alt", "");
  places.forEach((place) => {
    place.photos = place.photos.map((name) => (name === before ? fileName(taken.path) : name));
  });
  changed();
  showPhoto(photo);
}

async function replaceHero(img, file) {
  const large = await takeIn(file, 2400);
  const small = large && (await takeIn(file, 1000));
  if (!small) return;
  remember();
  img.setAttribute("src", large.path);
  img.setAttribute("width", large.width);
  img.setAttribute("height", large.height);
  img.setAttribute("alt", "");
  const phone = img.parentElement.querySelector("source");
  phone.setAttribute("srcset", small.path);
  phone.setAttribute("width", small.width);
  phone.setAttribute("height", small.height);
  changed();
  showPhoto(img);
}

function movePhoto(photo, step) {
  const item = itemOf(photo);
  const block = item.closest(".shoot, .group, .section");
  const items = [...block.querySelectorAll(":scope > .row > *")];
  const other = items[items.indexOf(item) + step];
  if (!other) return;
  remember();
  // Swap the two, so every row keeps the same number of photos.
  const space = page.createComment("");
  item.replaceWith(space);
  other.replaceWith(item);
  space.replaceWith(other);
  changed();
}

function removePhoto(photo) {
  remember();
  const row = photo.closest(".row");
  itemOf(photo).remove();
  if (!row.children.length) row.remove();
  dropMissingFromPlaces();
  showHome();
  changed();
}

/* The globe only shows photos that are on the page. */
function dropMissingFromPlaces() {
  const onPage = new Set([...page.querySelectorAll(".photo")].map((photo) => fileName(pathOf(photo))));
  places.forEach((place) => {
    place.photos = place.photos.filter((name) => onPage.has(name));
  });
}


/* The choices on the right */

function show(title, ...items) {
  const heading = element("h2", title);
  panel.replaceChildren(heading, ...items);
  panel.scrollTop = 0;
}

function element(tag, text = "", properties = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return Object.assign(node, properties);
}

const button = (text, onclick, className = "") =>
  element("button", text, { type: "button", onclick, className });

/* A labelled box. Everything typed in one visit counts as one Undo step. */
function box(label, value, onType, { long = false, hint = "" } = {}) {
  const input = element(long ? "textarea" : "input", "", { value, id: "box-" + label.toLowerCase().replace(/\W+/g, "-") });
  let started = false;
  input.addEventListener("focus", () => { started = false; });
  input.addEventListener("input", () => {
    if (!started) remember();
    started = true;
    onType(input.value.trim());
    changed();
  });
  const parts = [element("label", label, { htmlFor: input.id }), input];
  if (hint) parts.push(element("p", hint, { className: "hint" }));
  return parts;
}

function showHome() {
  chosen = null;
  show(
    "What would you like to change?",
    element("p", "Click a photo on the page to swap, move or delete it. Click any words to type over them."),
    element("p", "You can also drag a photo from your computer onto one on the page."),
    button("Top photo", actions.hero),
    button("Email, Instagram and Google", showDetails),
    button("Places on the globe", showPlaces),
    element("p", "Nothing changes on your live site until you click Publish.", { className: "hint" }),
    button("Lock editing on this computer", () => {
      if (isChanged() && !confirm("Your unpublished changes will be lost. Lock anyway?")) return;
      original = state();
      github.forgetKey();
      location.reload();
    })
  );
  highlight();
}

function showPhoto(photo) {
  chosen = photo;
  const isHero = photo.matches(HERO);
  const img = isHero ? photo : photo.querySelector("img");
  const caption = !isHero && photo.closest("figure")?.querySelector("figcaption");

  const parts = [
    element("img", "", { className: "preview", src: previewOf(img.getAttribute("src")), alt: "" }),
    button("Choose a different photo", async () => replacePhoto(photo, (await chooseFiles(false))[0]), "main"),
    ...box("Describe the photo", img.getAttribute("alt"), (words) => img.setAttribute("alt", words), {
      long: true,
      hint: "For Google and for people who can't see it. For example: Bride and groom on Bronte Beach.",
    }),
  ];
  if (caption) parts.push(...box("Caption under the photo", caption.textContent, (words) => { caption.textContent = words; }));
  if (isHero) {
    parts.push(element("p", "Your name sits over the top part, so choose a wide photo with plenty of light sky.", { className: "hint" }));
  } else {
    const pair = element("div", "", { className: "pair" });
    pair.append(button("Move earlier", () => movePhoto(photo, -1)), button("Move later", () => movePhoto(photo, 1)));
    parts.push(pair, button("Delete this photo", () => removePhoto(photo), "danger"));
  }
  parts.push(button("Done", showHome));
  show(isHero ? "Top photo" : "This photo", ...parts);
  highlight();
}

function showDetails() {
  chosen = null;
  const email = page.querySelector('.about-text a[href^="mailto:"]');
  const instagram = page.querySelector('.about-text a[href*="instagram.com"]');
  const setAll = (selectors, words) =>
    page.querySelectorAll(selectors).forEach((node) => node.setAttribute("content", words));

  show(
    "Email, Instagram and Google",
    ...box("Email", email.textContent, (words) => {
      email.textContent = words;
      email.setAttribute("href", "mailto:" + words);
      email.hidden = !words;
    }, { hint: "Everyone can see this. Leave it empty to hide it." }),
    ...box("Instagram name", instagram.getAttribute("href").split("instagram.com/")[1].replace(/\/$/, ""), (words) => {
      const name = words.replace(/^.*instagram\.com\//, "").replace(/^@/, "").split(/[/?]/)[0];
      instagram.setAttribute("href", `https://www.instagram.com/${encodeURIComponent(name)}/`);
      instagram.hidden = !name;
    }),
    ...box("Title on Google", page.title, (words) => {
      page.title = words;
      setAll('meta[property="og:title"]', words);
    }, { hint: "Say what you photograph and where. About 60 letters fits." }),
    ...box("Description on Google", page.querySelector('meta[name="description"]').content, (words) => {
      setAll('meta[name="description"], meta[property="og:description"]', words);
    }, { long: true, hint: "One or two sentences, about 150 letters." }),
    button("Done", showHome)
  );
  highlight();
}


/* Places on the globe */

function showPlaces() {
  chosen = null;
  const search = element("input", "", { id: "city", autocomplete: "off", placeholder: "Type a city, such as Tokyo" });
  const results = element("div", "", { className: "choices" });

  search.addEventListener("input", () => {
    const words = search.value.trim();
    if (words.length < 2) return results.replaceChildren();
    const simple = words.toLowerCase();
    const found = cities.filter(([name]) => name.toLowerCase().startsWith(simple)).slice(0, 6);
    results.replaceChildren(
      ...found.map(([name, country, latitude, longitude]) =>
        button(`${name}, ${country}`, () => addPlace(name, latitude, longitude))
      ),
      button(`Add "${words}" and find it on the map`, () => addPlace(words, -25, 134))
    );
  });

  const list = element("div", "", { className: "choices" });
  list.append(...places.map((place) => {
    const count = place.photos.length;
    return button(`${place.name} (${count} photo${count === 1 ? "" : "s"})`, () => showPlace(place));
  }));

  show(
    "Places on the globe",
    list,
    element("label", "Add a place", { htmlFor: "city" }),
    search,
    results,
    button("Done", showHome)
  );
  highlight();
}

function addPlace(name, latitude, longitude) {
  remember();
  const place = { name, latitude, longitude, photos: [] };
  places.push(place);
  changed();
  showPlace(place);
}

function showPlace(place) {
  const map = element("div", "", { className: "picker" });
  const pin = element("i");
  const setPin = () => {
    pin.style.left = ((place.longitude + 180) / 360) * 100 + "%";
    pin.style.top = ((90 - place.latitude) / 180) * 100 + "%";
  };
  map.append(element("img", "", { src: "/images/globe/earth.webp", alt: "Map of the world" }), pin);
  map.addEventListener("click", (event) => {
    const area = map.getBoundingClientRect();
    remember();
    place.longitude = Number((((event.clientX - area.left) / area.width) * 360 - 180).toFixed(2));
    place.latitude = Number((90 - ((event.clientY - area.top) / area.height) * 180).toFixed(2));
    setPin();
    changed();
  });
  setPin();

  const thumbs = element("div", "", { className: "thumbs" });
  page.querySelectorAll(".photo").forEach((photo) => {
    const path = pathOf(photo);
    const name = fileName(path);
    const tick = button("", () => {
      remember();
      const on = !place.photos.includes(name);
      place.photos = on ? [...place.photos, name] : place.photos.filter((each) => each !== name);
      tick.setAttribute("aria-pressed", on);
      changed();
    });
    const words = photo.querySelector("img").getAttribute("alt") || "Photo";
    tick.setAttribute("aria-pressed", place.photos.includes(name));
    tick.setAttribute("aria-label", words);
    tick.append(element("img", "", { src: previewOf(path), alt: "", loading: "lazy" }));
    thumbs.append(tick);
  });

  show(
    place.name,
    ...box("Name", place.name, (words) => { place.name = words; }),
    element("p", "Click the map to move the pin.", { className: "hint" }),
    map,
    element("p", "Which photos did you take here?"),
    thumbs,
    ...(places.length > 1
      ? [button("Remove this place", () => {
          remember();
          places = places.filter((each) => each !== place);
          changed();
          showPlaces();
        }, "danger")]
      : []),
    button("Done", showPlaces)
  );
}


/* Publishing */

$("#publish").addEventListener("click", publish);

async function publish() {
  publishing = true;
  update();
  say("Publishing…");
  const before = state();
  try {
    if (panel.contains(document.activeElement)) document.activeElement.blur();
    const heroPath = page.querySelector(HERO).getAttribute("src");
    const heroChanged = newPhotos.has(heroPath) && !opened.files.has(heroPath);
    const nameChanged = readPage(original.page).querySelector("h1").textContent !== page.querySelector("h1").textContent;

    const photos = nameNewPhotos();
    if (heroChanged || nameChanged) {
      const hero = page.querySelector(HERO).getAttribute("src");
      const picture = photos[hero] || (await (await fetch(previewOf(hero))).blob());
      photos["images/share.jpg"] = await shareImage(picture, page.querySelector("h1").textContent);
    }

    const texts = {
      [PAGE_FILE]: writePage(page),
      [PLACES_FILE]: writePlaces(opened.texts[1], places),
    };
    const stillUsed = photosIn(state());
    const remove = [...photosIn(original)].filter((path) => !stillUsed.has(path));

    const saved = await github.save(opened, { texts, photos, remove });
    opened = { ...saved, texts: Object.values(texts) };
    original = state();
    history.length = 0;
    publishing = false;
    showHome();
    draw();
    update();
    waitUntilLive(texts[PAGE_FILE], texts[PLACES_FILE]);
  } catch (problem) {
    page = readPage("<!doctype html>" + before.page);
    places = JSON.parse(before.places);
    publishing = false;
    showHome();
    changed();
    say(problem.message, true);
  }
}

function photosIn({ page: html, places: list }) {
  const found = new Set(html.match(/images\/[\w.-]+\.(?:webp|jpe?g|png)/g));
  JSON.parse(list).forEach((place) => place.photos.forEach((name) => found.add("images/" + name)));
  return found;
}

/* Gives each new photo a file name that says what is in it, which helps Google.
   Returns the photos to upload. */
function nameNewPhotos() {
  const taken = new Set([...opened.files.keys(), ...photosIn(state())]);
  const uploads = {};

  const rename = (path, words) => {
    const photo = newPhotos.get(path);
    if (!photo) return path;
    const start = `images/${words.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s-]/g, "").trim().split(/[\s-]+/).slice(0, 7).join("-") || "photo"}`;
    let next = `${start}.${ending(photo.blob)}`;
    for (let n = 2; taken.has(next); n += 1) next = `${start}-${n}.${ending(photo.blob)}`;
    taken.add(next);
    newPhotos.set(next, photo);
    uploads[next] = photo.blob;
    return next;
  };

  page.querySelectorAll(".photo").forEach((photo) => {
    const img = photo.querySelector("img");
    const before = pathOf(photo);
    if (!newPhotos.has(before) || opened.files.has(before)) return;
    if (!img.getAttribute("alt")) img.setAttribute("alt", `${titleOf(photo)}, photo by ${page.querySelector("h1").textContent}`);
    const after = rename(before, img.getAttribute("alt"));
    img.setAttribute("src", after);
    photo.setAttribute("href", after);
    places.forEach((place) => {
      place.photos = place.photos.map((name) => (name === fileName(before) ? fileName(after) : name));
    });
  });

  const hero = page.querySelector(HERO);
  if (newPhotos.has(hero.getAttribute("src")) && !opened.files.has(hero.getAttribute("src"))) {
    const phone = hero.parentElement.querySelector("source");
    if (!hero.getAttribute("alt")) hero.setAttribute("alt", `Photo by ${page.querySelector("h1").textContent}`);
    hero.setAttribute("src", rename(hero.getAttribute("src"), "top " + hero.getAttribute("alt")));
    phone.setAttribute("srcset", rename(phone.getAttribute("srcset"), "phone " + hero.getAttribute("alt")));
  }
  return uploads;
}

/* GitHub takes a minute or so to update the site. Say when it has. */
async function waitUntilLive(html, list) {
  const version = opened.commit;
  const tell = (message) => {
    if (opened.commit === version && !isChanged() && !publishing) say(message);
  };
  tell("Saved. Your live site will update in a minute or two…");
  for (let tries = 0; tries < 40; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10000));
    if (opened.commit !== version) return;
    const live = await Promise.all(
      [PAGE_FILE, PLACES_FILE].map((path) =>
        fetch(`/${path}?check=${Date.now()}`, { cache: "no-store" }).then((r) => r.text()).catch(() => "")
      )
    );
    if (live[0] === html && live[1] === list) return tell("Your changes are live.");
  }
  tell("Saved. GitHub is taking longer than usual, so check your live site in a few minutes.");
}
