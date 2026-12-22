/* The globe. The places on it come from js/places.js, so nothing in this file
   needs changing when you add one.

   The globe is drawn with WebGL, which is built into every current browser.
   Where it is not available, the still picture in index.html stays in place. */

(function () {
  "use strict";

  const globe = document.querySelector(".globe");
  if (!globe || typeof PLACES === "undefined" || !PLACES.length) return;

  const TEXTURES = ["images/globe/earth.webp", "images/globe/clouds.webp"];
  const RADIUS = 0.9;              // size of the Earth inside its square
  const CLOUD_LAP = 900000;        // milliseconds for the clouds to go around once
  const RADIANS = Math.PI / 180;

  const canvas = globe.querySelector("canvas");
  const list = document.querySelector(".place-list");
  const grid = document.querySelector(".place-photos");
  const stillOnly = window.matchMedia("(prefers-reduced-motion: reduce)");

  let longitude = PLACES[0].longitude - 13;
  let latitude = -22;
  let speed = 0;                   // spin left over after a drag, degrees per second
  let target = null;               // place the globe is turning to
  let touched = false;             // true once a visitor has used the globe
  let dragged = false;             // stops a drag from also counting as a click
  let sphere = null;


  /* Places: a pin on the globe and a button in the list for each one. */

  const pins = PLACES.map(function (place) {
    const pin = document.createElement("button");
    pin.type = "button";
    pin.className = "pin";
    pin.tabIndex = -1;             // keyboard visitors use the list instead
    pin.setAttribute("aria-hidden", "true");
    pin.append(textSpan(place.name));
    pin.addEventListener("click", function () {
      if (!dragged) choose(place, true);
    });
    globe.append(pin);
    return pin;
  });

  const buttons = PLACES.map(function (place) {
    const count = place.photos.length;
    const button = document.createElement("button");
    button.type = "button";
    button.append(textSpan(place.name));
    if (count) button.append(textSpan(count + (count === 1 ? " photo" : " photos")));
    button.addEventListener("click", function () {
      choose(place, true);
    });
    list.append(button);
    return button;
  });

  function textSpan(text) {
    const span = document.createElement("span");
    span.textContent = text;
    return span;
  }

  function choose(place, turn) {
    const index = PLACES.indexOf(place);
    pins.forEach(function (pin, i) {
      pin.classList.toggle("chosen", i === index);
    });
    buttons.forEach(function (button, i) {
      button.setAttribute("aria-pressed", String(i === index));
    });
    grid.replaceChildren(...place.photos.map(function (file) {
      return smallPhoto(file, place);
    }));

    if (!turn) return;
    touched = true;
    speed = 0;
    target = {
      longitude: place.longitude,
      latitude: Math.max(-50, Math.min(50, place.latitude)),
    };
  }

  function smallPhoto(file, place) {
    const original = document.querySelector('.row .photo[href$="/' + file + '"] img');
    const link = document.createElement("a");
    const img = document.createElement("img");
    link.className = "photo";
    link.href = "images/" + file;
    img.loading = "lazy";
    img.src = link.href;
    img.alt = original ? original.alt : "Photo taken in " + place.name;
    img.width = img.height = 200;
    link.append(img);
    return link;
  }

  choose(PLACES[0], false);


  /* Dragging. */

  let lastX = 0;
  let lastY = 0;
  let lastTime = 0;
  let travelled = 0;
  let holding = false;

  globe.addEventListener("pointerdown", function (event) {
    holding = touched = true;
    dragged = false;
    target = null;
    speed = travelled = 0;
    lastX = event.clientX;
    lastY = event.clientY;
    lastTime = event.timeStamp;
  });

  window.addEventListener("pointermove", function (event) {
    if (!holding) return;
    const degrees = 115 / globe.clientWidth;
    const x = event.clientX - lastX;
    const y = event.clientY - lastY;
    const seconds = Math.max(0.008, (event.timeStamp - lastTime) / 1000);
    travelled += Math.abs(x) + Math.abs(y);
    if (travelled > 6) dragged = true;
    longitude -= x * degrees;
    latitude = Math.max(-70, Math.min(70, latitude + y * degrees));
    speed = Math.max(-160, Math.min(160, (-x * degrees) / seconds));
    lastX = event.clientX;
    lastY = event.clientY;
    lastTime = event.timeStamp;
  });

  ["pointerup", "pointercancel"].forEach(function (name) {
    window.addEventListener(name, function (event) {
      if (holding && event.timeStamp - lastTime > 80) speed = 0;
      holding = false;
    });
  });


  /* Movement. Works out where the globe should be `seconds` after last time. */

  function move(seconds, now) {
    if (target) {
      const x = ((target.longitude - longitude + 540) % 360 + 360) % 360 - 180;
      const y = target.latitude - latitude;
      const step = stillOnly.matches ? 1 : 1 - Math.exp(-5.6 * seconds);
      longitude += x * step;
      latitude += y * step;
      if (Math.abs(x) + Math.abs(y) < 0.1) target = null;
    } else if (!holding && !stillOnly.matches) {
      if (Math.abs(speed) > 1) {
        longitude += speed * seconds;
        speed *= Math.exp(-3.7 * seconds);
      } else if (!touched) {
        // A slow sway until someone takes hold of it.
        longitude = PLACES[0].longitude - 13 + 14 * Math.sin(now / 5200);
      }
    }
  }

  function placePins() {
    const middle = globe.clientWidth / 2;
    const tilt = latitude * RADIANS;
    PLACES.forEach(function (place, i) {
      const turn = (place.longitude - longitude) * RADIANS;
      const north = place.latitude * RADIANS;
      const x = Math.cos(north) * Math.sin(turn);
      const y = Math.cos(tilt) * Math.sin(north) - Math.sin(tilt) * Math.cos(north) * Math.cos(turn);
      const front = Math.sin(tilt) * Math.sin(north) + Math.cos(tilt) * Math.cos(north) * Math.cos(turn);
      pins[i].style.visibility = front > 0.12 ? "visible" : "hidden";
      pins[i].style.transform =
        "translate(" + (middle + x * middle * RADIUS) + "px, " + (middle - y * middle * RADIUS) + "px)";
    });
  }


  /* Drawing. The pictures load when the map is near, and drawing stops
     whenever the map is off the screen, so the rest of the page stays quick. */

  let visible = false;
  let running = false;
  let started = 0;
  let previous = 0;

  function frame(now) {
    if (!visible || !sphere) {
      running = false;
      return;
    }
    requestAnimationFrame(frame);
    // Half speed is plenty for drifting clouds; full speed while it is turning.
    const busy = holding || target || Math.abs(speed) > 1;
    if (!busy && now - previous < 30) return;
    if (!started) started = now;
    move(Math.min(0.1, (now - previous) / 1000), now - started);
    previous = now;
    const drift = stillOnly.matches ? 0 : ((now - started) / CLOUD_LAP) % 1;
    sphere.draw(longitude * RADIANS, latitude * RADIANS, drift);
    placePins();
    globe.classList.add("ready");
  }

  function run() {
    if (running || !visible || !sphere) return;
    running = true;
    previous = performance.now();
    requestAnimationFrame(frame);
  }

  let loading = false;
  new IntersectionObserver(function (entries) {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible && !loading) {
      loading = true;
      Promise.all(TEXTURES.map(loadImage)).then(function (images) {
        sphere = makeSphere(canvas, images);
        run();
      }).catch(keepStillPicture);
    }
    run();
  }, { rootMargin: "300px" }).observe(globe);

  canvas.addEventListener("webglcontextlost", keepStillPicture);

  function keepStillPicture() {
    sphere = null;
    globe.classList.remove("ready");
    pins.forEach(function (pin) {
      pin.style.visibility = "hidden";
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = reject;
      img.src = src;
    });
  }


  /* The Earth itself: a relief map, drifting clouds and their shadows, sunlight
     from the upper left, and a thin glow of air around the edge. */

  function makeSphere(canvas, images) {
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error("WebGL is not available");

    const program = gl.createProgram();
    [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]].forEach(function (part) {
      const shader = gl.createShader(part[0]);
      gl.shaderSource(shader, part[1]);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error("The globe could not be drawn");
    }
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "corner");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

    images.forEach(function (image, i) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    });

    function setting(name) {
      return gl.getUniformLocation(program, name);
    }
    const view = setting("view");
    const edge = setting("edge");
    const drift = setting("drift");
    gl.uniform1i(setting("earth"), 0);
    gl.uniform1i(setting("clouds"), 1);
    gl.uniform1f(setting("scale"), 1 / RADIUS);

    return {
      draw: function (longitude, latitude, cloudDrift) {
        const sharpness = Math.min(window.devicePixelRatio || 1, globe.clientWidth > 700 ? 1.5 : 2);
        const size = Math.round(globe.clientWidth * sharpness);
        if (canvas.width !== size) {
          canvas.width = canvas.height = size;
          gl.viewport(0, 0, size, size);
        }
        gl.uniform2f(view, longitude, latitude);
        gl.uniform1f(edge, 3 / (size * RADIUS));
        gl.uniform1f(drift, cloudDrift);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
    };
  }

  const VERTEX = `
    attribute vec2 corner;
    varying vec2 position;
    void main() {
      position = corner;
      gl_Position = vec4(corner, 0.0, 1.0);
    }
  `;

  const FRAGMENT = `
    precision highp float;
    const float PI = 3.14159265;
    varying vec2 position;
    uniform vec2 view;          // longitude and latitude at the centre
    uniform float scale;        // room left around the Earth for the glow
    uniform float edge;         // softens the outline
    uniform float drift;        // how far the clouds have moved
    uniform sampler2D earth;
    uniform sampler2D clouds;

    void main() {
      vec2 p = position * scale;
      float r = length(p);
      vec3 sun = normalize(vec3(-0.55, 0.55, 0.63));

      // Glow of air outside the outline, brighter on the sunny side.
      float side = dot(p / max(r, 0.001), normalize(vec2(-0.7, 0.7))) * 0.5 + 0.5;
      float glow = exp(-max(r - 1.0, 0.0) * 26.0)
        * (1.0 - smoothstep(1.0, scale, r)) * (0.22 + 0.68 * side);

      float inside = 1.0 - smoothstep(1.0 - edge, 1.0, r);
      vec3 color = vec3(0.0);

      if (inside > 0.0) {
        float z = sqrt(max(0.0, 1.0 - r * r));
        vec3 surface = vec3(p, z);

        // Which part of the map is under this pixel.
        float up = cos(view.y) * p.y + sin(view.y) * z;
        float depth = cos(view.y) * z - sin(view.y) * p.y;
        float longitude = view.x + atan(p.x, depth);
        float latitude = asin(clamp(up, -1.0, 1.0));
        vec2 map = vec2(fract(longitude / (2.0 * PI) + 0.5), 0.5 - latitude / PI);

        color = texture2D(earth, map).rgb;
        float sea = smoothstep(0.04, 0.16, color.b - color.r);

        // Clouds, and the shadows they cast.
        vec2 moved = map + vec2(drift, 0.0);
        float cloud = texture2D(clouds, fract(moved)).r;
        float shadow = texture2D(clouds, fract(moved - vec2(0.0035, 0.004))).r;
        color *= 1.0 - 0.34 * shadow * (1.0 - cloud);

        // Sunlight, and its shine on the sea.
        float light = dot(surface, sun);
        float shine = max(reflect(-sun, surface).z, 0.0);
        color += sea * 0.20 * pow(shine, 14.0);
        color = mix(color, vec3(0.98, 0.99, 1.0), cloud * 0.80);
        color *= mix(0.64, 1.10, smoothstep(-0.35, 0.80, light));

        // Haze towards the edge.
        color = mix(color, vec3(0.80, 0.90, 0.95),
          pow(1.0 - z, 2.6) * (0.25 + 0.65 * smoothstep(-0.2, 0.7, light)));
      }

      color = min(color, 1.0);
      gl_FragColor = vec4(
        color * inside + vec3(0.97, 0.99, 1.0) * glow * (1.0 - inside),
        inside + glow * (1.0 - inside));
    }
  `;
})();
