/* Gets photos ready for the website: smaller, quick to load, and without the
   hidden details (such as location) that cameras store in them. */

export async function prepare(file, longSide = 2000) {
  let picture;
  try {
    picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`"${file.name}" couldn't be opened. Save it as a JPG first, then choose it again.`);
  }
  const scale = Math.min(1, longSide / Math.max(picture.width, picture.height));
  const canvas = draw(Math.round(picture.width * scale), Math.round(picture.height * scale), (pen, w, h) => {
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, 0, 0, w, h);
  });
  picture.close();
  return { blob: await compress(canvas), width: canvas.width, height: canvas.height };
}

/* The picture people see when the link is shared: the top photo and the name. */
export async function shareImage(photo, name) {
  await document.fonts.load('176px "Libre Caslon Condensed"');
  const picture = await createImageBitmap(photo);
  const canvas = draw(1200, 630, (pen, w, h) => {
    const scale = Math.max(w / picture.width, h / picture.height);
    pen.drawImage(picture, (w - picture.width * scale) / 2, 0, picture.width * scale, picture.height * scale);
    pen.fillStyle = "#1b1c1d";
    pen.textAlign = "center";
    pen.font = '176px "Libre Caslon Condensed"';
    pen.fillText(name, w / 2, 156, w - 80);
  });
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}

export const ending = (blob) => (blob.type === "image/webp" ? "webp" : "jpg");

function draw(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, width, height);
  paint(pen, width, height);
  return canvas;
}

/* WebP where the browser can make it, otherwise JPG (Safari). */
async function compress(canvas) {
  const make = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.82));
  const webp = await make("image/webp");
  return webp && webp.type === "image/webp" ? webp : make("image/jpeg");
}
