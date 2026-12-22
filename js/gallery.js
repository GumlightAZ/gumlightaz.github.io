/* Shoot buttons and the large photo view.
   Nothing in this file needs changing when you add or swap photos. */

(function () {
  "use strict";

  /* Shoot buttons: one for each .shoot, named after its title. */

  document.querySelectorAll(".shoots").forEach(function (group) {
    const shoots = Array.from(group.querySelectorAll(".shoot")).filter(function (shoot) {
      return shoot.querySelector(".photo");
    });
    if (!shoots.length) return;
    const tabs = document.createElement("div");
    tabs.className = "tabs";

    function open(chosen) {
      shoots.forEach(function (shoot, i) {
        shoot.classList.toggle("open", i === chosen);
        tabs.children[i].setAttribute("aria-pressed", String(i === chosen));
      });
    }

    shoots.forEach(function (shoot, i) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = shoot.querySelector("h4").textContent;
      button.addEventListener("click", function () {
        open(i);
      });
      tabs.append(button);
    });

    group.querySelector(".shoots-heading").append(tabs);
    open(0);
  });

  /* Keep each row lined up when a photo is swapped for one of another shape. */

  document.querySelectorAll(".row img").forEach(function (img) {
    function fitShape() {
      if (!img.naturalWidth) return;
      const item = img.closest(".row > *");
      const ratio = img.naturalWidth / img.naturalHeight;
      const current = parseFloat(item.style.getPropertyValue("--ratio")) || 0;
      if (Math.abs(ratio - current) < 0.02) return;
      item.style.setProperty("--ratio", ratio.toFixed(3));
      img.width = img.naturalWidth;
      img.height = img.naturalHeight;
    }

    if (img.complete) fitShape();
    img.addEventListener("load", fitShape);
  });

  /* Large photo view. */

  const viewer = document.querySelector(".viewer");
  if (!viewer || !viewer.showModal) return; // very old browser: links open the photo itself

  const picture = document.createElement("img");
  viewer.querySelector(".viewer-photo").append(picture);
  const caption = viewer.querySelector(".viewer-caption");
  const photos = [];
  let position = 0;

  function describe(link) {
    const figure = link.closest("figure");
    const shoot = link.closest(".shoot");
    const title =
      (figure && figure.querySelector("figcaption")) ||
      (shoot && shoot.querySelector("h4"));
    return {
      src: link.href,
      alt: link.querySelector("img").alt,
      caption: title ? title.textContent : "",
    };
  }

  document.querySelectorAll("main .photo").forEach(function (link) {
    photos.push(describe(link));
  });

  function show(index) {
    position = (index + photos.length) % photos.length;
    const photo = photos[position];
    picture.src = photo.src;
    picture.alt = photo.alt;
    caption.textContent = photo.caption;
    // Fetch the next photo early so it appears straight away.
    new Image().src = photos[(position + 1) % photos.length].src;
  }

  document.addEventListener("click", function (event) {
    const link = event.target.closest(".photo");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();

    let index = photos.findIndex(function (photo) {
      return photo.src === link.href;
    });
    if (index < 0) index = photos.push(describe(link)) - 1;
    show(index);
    viewer.showModal();
  });

  viewer.addEventListener("click", function (event) {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.value === "close") viewer.close();
    else show(position + Number(button.value));
  });

  viewer.addEventListener("keydown", function (event) {
    if (event.key === "ArrowRight") show(position + 1);
    if (event.key === "ArrowLeft") show(position - 1);
  });

  // Swipe on phones.
  let startX = null;
  viewer.addEventListener("touchstart", function (event) {
    startX = event.touches.length === 1 ? event.touches[0].clientX : null;
  }, { passive: true });
  viewer.addEventListener("touchend", function (event) {
    if (startX === null) return;
    const distance = event.changedTouches[0].clientX - startX;
    if (Math.abs(distance) > 50) show(position + (distance < 0 ? 1 : -1));
    startX = null;
  });
})();
