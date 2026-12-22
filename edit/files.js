/* Turns the website's files into something to edit, and back into tidy files. */

export const readPage = (text) => new DOMParser().parseFromString(text, "text/html");

export function writePage(page) {
  tidy(page.querySelector("main"), 1);
  return (
    "<!doctype html>\n" +
    page.documentElement.outerHTML
      .replace(/^(<html[^>]*>)\s*/, "$1\n")
      .replace(/<\/head>\s*<body>/, "</head>\n<body>")
      .replace(/ (crossorigin|defer|autofocus|hidden)=""/g, " $1")
      .replace(/\s*<\/body>\s*<\/html>\s*$/, "\n</body>\n</html>\n")
  );
}

/* Puts each photo, row and section on its own line, neatly indented. */
function tidy(parent, depth) {
  const nodes = [...parent.childNodes].filter((node) => node.nodeType !== 3 || node.data.trim());
  const isWords = nodes.some((node) => node.nodeType === 3) || parent.matches("p, canvas");
  if (isWords || !nodes.length) return;

  const line = (level) => "\n" + "  ".repeat(level);
  parent.replaceChildren();
  nodes.forEach((node, i) => {
    const previous = nodes[i - 1];
    const starts = node.nodeType === 8 || (node.nodeType === 1 && node.matches(".group, .shoot"));
    const space = previous && previous.nodeType !== 8 && starts ? "\n" : "";
    parent.append(space + line(depth + 1), node);
    if (node.nodeType === 1) tidy(node, depth + 1);
  });
  parent.append(line(depth));
}

/* js/places.js: the notes at the top are kept, the list is written again. */

const LIST = /const PLACES = (\[[\s\S]*\]);\s*$/;

export function readPlaces(text) {
  const list = text.match(LIST);
  try {
    return JSON.parse(
      list[1]
        .replace(/^(\s*)(\w+):/gm, '$1"$2":')
        .replace(/,(\s*[\]}])/g, "$1")
    );
  } catch {
    throw new Error("The list in js/places.js has a typing mistake in it, so it couldn't be opened.");
  }
}

export function writePlaces(text, places) {
  const items = places.map((place) => [
    "  {",
    `    name: ${JSON.stringify(place.name)},`,
    `    latitude: ${place.latitude},`,
    `    longitude: ${place.longitude},`,
    place.photos.length ? "    photos: [" : "    photos: [],",
    ...place.photos.map((photo) => `      ${JSON.stringify(photo)},`),
    ...(place.photos.length ? ["    ],"] : []),
    "  },",
  ]);
  const list = `const PLACES = [\n${items.flat().map((line) => line + "\n").join("")}];\n`;
  return text.replace(LIST, () => list);
}
