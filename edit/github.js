/* Reads the website's files from GitHub and saves changes back to it. */

export const OWNER = "GumlightAZ";
export const REPOSITORY = "gumlightaz.github.io";
const BRANCH = "main";
const STORE = "gumlight-key";

let key = localStorage.getItem(STORE) || sessionStorage.getItem(STORE) || "";

export const hasKey = () => Boolean(key);

export const keyPage =
  "https://github.com/settings/personal-access-tokens/new?" +
  new URLSearchParams({
    name: "Edit Gumlight",
    description: "Lets the Gumlight editing page save changes",
    target_name: OWNER,
    expires_in: "366",
    contents: "write",
  });

export function forgetKey() {
  key = "";
  localStorage.removeItem(STORE);
  sessionStorage.removeItem(STORE);
}

/* Checks that a key can save to the website before keeping it. */
export async function useKey(value, remember) {
  key = value.trim();
  try {
    await call("git/blobs", { method: "POST", body: { content: "", encoding: "utf-8" } });
  } catch (error) {
    key = "";
    throw error;
  }
  (remember ? localStorage : sessionStorage).setItem(STORE, key);
}

async function call(path, { method = "GET", body, raw } = {}) {
  let response;
  try {
    response = await fetch(`https://api.github.com/repos/${OWNER}/${REPOSITORY}/${path}`, {
      method,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Couldn't reach GitHub. Check your internet connection and try again.");
  }
  if (response.ok) return raw ? response.text() : response.json();

  const error = new Error(
    {
      401: "GitHub didn't accept this key. It may have expired or been copied incompletely.",
      403: "This key can't save changes. Make a new one with Contents set to Read and write.",
      404: `This key can't open the website's files. Make a new one and pick ${REPOSITORY}.`,
    }[response.status] || `GitHub had a problem (${response.status}). Try again in a minute.`
  );
  error.status = response.status;
  throw error;
}

async function latest() {
  const branch = await call(`git/ref/heads/${BRANCH}`);
  const commit = branch.object.sha;
  const listing = await call(`git/trees/${commit}?recursive=1`);
  const files = new Map(
    listing.tree.filter((item) => item.type === "blob").map((item) => [item.path, item.sha])
  );
  return { commit, files };
}

/* Loads the newest version of the named text files. */
export async function load(names) {
  const version = await latest();
  const texts = await Promise.all(
    names.map((name) => call(`contents/${name}?ref=${version.commit}`, { raw: true }))
  );
  return { ...version, texts };
}

/* Saves everything as one change.
   texts: { path: words }, photos: { path: Blob }, remove: [path] */
export async function save(opened, { texts, photos, remove }) {
  const now = await latest();
  const clash = Object.keys(texts).some((path) => now.files.get(path) !== opened.files.get(path));
  if (clash) {
    throw new Error("The site was changed somewhere else after you opened this page. Reload this page, then make your changes again.");
  }

  const tree = Object.entries(texts).map(([path, content]) => entry(path, { content }));
  for (const [path, blob] of Object.entries(photos)) {
    const saved = await call("git/blobs", {
      method: "POST",
      body: { content: await toBase64(blob), encoding: "base64" },
    });
    tree.push(entry(path, { sha: saved.sha }));
  }
  for (const path of remove) {
    if (now.files.has(path)) tree.push(entry(path, { sha: null }));
  }

  const newTree = await call("git/trees", { method: "POST", body: { base_tree: now.commit, tree } });
  const commit = await call("git/commits", {
    method: "POST",
    body: { message: "Update the site from the editing page", tree: newTree.sha, parents: [now.commit] },
  });
  await call(`git/refs/heads/${BRANCH}`, { method: "PATCH", body: { sha: commit.sha } });
  return latest();
}

const entry = (path, content) => ({ path, mode: "100644", type: "blob", ...content });

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(new Error("A photo couldn't be read. Choose it again."));
    reader.readAsDataURL(blob);
  });
}
