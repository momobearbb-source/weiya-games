/* Amy｜全鋒尾牙互動競賽 */
(() => {
  const colors = ['#31ddab', '#ff5262', '#ffd64b', '#64aaff', '#b774ff', '#ff9849', '#f476b7', '#aee549',
    '#38daf2', '#ff793e', '#eaaaff', '#d8fff9', '#c59766', '#f4ef59', '#456ae6', '#fdadba'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const pendingArt = new Set();
  const art = Object.fromEntries(Object.entries({
    ready: '/img/hero-ready.webp',
    climb: '/img/hero-climb.webp',
    gorillaFlex: '/img/gorilla-flex.webp',
    gorillaLeft: '/img/gorilla-left.webp',
    gorillaRight: '/img/gorilla-right.webp',
    gorillaBoth: '/img/gorilla-both.webp',
    cheer: '/img/hero-cheer.webp',
    crown: '/img/palm-crown.webp',
    trunk: '/img/palm-trunk.webp',
    bark: '/img/pov-palm-bark.webp',
    upCrown: '/img/pov-palm-crown.webp',
    coconut: '/img/coconut.webp',
    grip: '/img/pov-tree-grip.webp',
    cup: '/img/pov-coconut-grip.webp',
  }).map(([key, file]) => {
    const image = new Image();
    image.decoding = 'async';
    image.addEventListener('load', () => {
      for (const draw of pendingArt) draw();
      if (Object.values(art).every((img) => img.complete)) pendingArt.clear();
    });
    image.src = file;
    return [key, image];
  }));

  function seed(value) {
    return Array.from(String(value)).reduce((hash, letter) => (Math.imul(hash, 31) + letter.codePointAt(0)) >>> 0, 0);
  }

  function scarfColor(scarf, name = '') {
    if (!Number.isSafeInteger(scarf) || scarf < 0) return colors[seed(name) % colors.length];
    if (scarf < colors.length) return colors[scarf];
    const angle = (scarf * 137.507764) % 360;
    const saturation = .69 + (scarf % 3) * .10;
    const lightness = .48 + (scarf % 4) * .077;
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const second = chroma * (1 - Math.abs((angle / 60) % 2 - 1));
    const offset = lightness - chroma / 2;
    const sectors = [[chroma,second,0],[second,chroma,0],[0,chroma,second],[0,second,chroma],[second,0,chroma],[chroma,0,second]];
    return '#' + sectors[Math.floor(angle / 60)].map((n) => Math.round((n + offset) * 255).toString(16).padStart(2, '0')).join('');
  }

  const originals = new Map();
  const costumes = new Map();
  function dressed(pose, color) {
    const image = art[pose];
    if (!image?.naturalWidth) return image || art.cheer;
    const key = pose + color;
    if (costumes.has(key)) return costumes.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!originals.has(pose)) {
      ctx.drawImage(image, 0, 0);
      const source = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const fabric = [];
      for (let i = 0; i < source.data.length; i += 4) {
        const r = source.data[i], g = source.data[i + 1], b = source.data[i + 2], a = source.data[i + 3];
        if (a > 18 && r - g > 27 && b - g > 18 && b > r * .34) fabric.push(i);
      }
      originals.set(pose, { source, fabric });
    }
    const { source, fabric } = originals.get(pose);
    const pixels = new Uint8ClampedArray(source.data);
    const ink = [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16));
    for (const i of fabric) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      const amount = clamp((Math.min(r - g, b - g) - 14) / 39, 0, 1);
      const shade = .36 + (r * .59 + b * .25) / 255;
      const shine = Math.max(0, (g - 40) / 520);
      for (let k = 0; k < 3; k++) {
        const value = ink[k] * shade + (255 - ink[k]) * shine;
        pixels[i + k] += (value - pixels[i + k]) * amount;
      }
    }
    ctx.putImageData(new ImageData(pixels, canvas.width, canvas.height), 0, 0);
    if (costumes.size >= 42) costumes.delete(costumes.keys().next().value);
    costumes.set(key, canvas);
    return canvas;
  }

  const chestBeat = ['gorillaFlex', 'gorillaLeft', 'gorillaFlex', 'gorillaRight', 'gorillaFlex', 'gorillaBoth',
    'gorillaFlex', 'gorillaLeft', 'gorillaFlex', 'gorillaRight', 'gorillaBoth', 'gorillaFlex'];
  const beatMs = 124;
  const celebrationMs = chestBeat.length * beatMs;
  function gorilla(elapsed, color) {
    const frame = reduced ? chestBeat[0] : chestBeat[Math.min(chestBeat.length - 1, Math.floor(elapsed / beatMs))];
    return dressed(art[frame]?.naturalWidth ? frame : 'cheer', color);
  }

  function gradient(ctx, x0, y0, x1, y1, stops) {
    const fill = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([offset, color]) => fill.addColorStop(offset, color));
    return fill;
  }

  function ellipse(ctx, x, y, rx, ry, fill, stroke, line = 2) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (!stroke) return;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = line;
    ctx.stroke();
  }

  function softShadow(ctx, x, y, width, height, opacity = .46) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(width, height);
    const shading = ctx.createRadialGradient(0, 0, .06, 0, 0, 1);
    shading.addColorStop(0, 'rgba(22, 34, 29, ' + opacity + ')');
    shading.addColorStop(1, 'rgba(22, 34, 29, 0)');
    ellipse(ctx, 0, 0, 1, 1, shading);
    ctx.restore();
  }

  function palmShadow(ctx, x, y, width, opacity) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(.28);
    softShadow(ctx, width * .32, 0, width * .61, width * .048, opacity);
    softShadow(ctx, width * .69, 0, width * .28, width * .10, opacity * .65);
    ctx.restore();
  }

  function paint(ctx, asset, x, y, width, options = {}) {
    if (!asset) return;
    const nativeWidth = asset.naturalWidth ?? asset.width;
    const nativeHeight = asset.naturalHeight ?? asset.height;
    if (!nativeWidth) return;
    const { ax = .5, ay = .5, flip = 1, angle = 0, height = width * nativeHeight / nativeWidth, forearmTo, forearmDrift = 0 } = options;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(flip, 1);
    const left = -width * ax;
    const top = -height * ay;
    if (forearmTo > y + top + height) {
      const split = Math.round(nativeHeight * .68);
      const handHeight = height * split / nativeHeight;
      ctx.drawImage(asset, 0, 0, nativeWidth, split, left, top, width, handHeight);
      const cuff = top + handHeight;
      const length = forearmTo - y - cuff + 6;
      ctx.translate(left, cuff);
      ctx.transform(1, 0, forearmDrift / length, 1, 0, 0);
      ctx.drawImage(asset, 0, split, nativeWidth, nativeHeight - split, 0, 0, width, length);
    } else {
      ctx.drawImage(asset, left, top, width, height);
    }
    ctx.restore();
  }

  function createCanvas(canvas, draw) {
    const ctx = canvas.getContext('2d');
    let width = 0, height = 0, time = 0, visible = false, frame = 0;
    const resize = ([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.imageSmoothingQuality = 'high';
      schedule();
    };
    function render(now) {
      frame = 0;
      if (!visible || !width || !height) return;
      const dt = Math.min(.055, (now - time) / 1000);
      time = now;
      ctx.clearRect(0, 0, width, height);
      if (draw(ctx, width, height, now, dt)) schedule();
    }
    function schedule() {
      if (!frame && visible) frame = requestAnimationFrame(render);
    }
    new ResizeObserver(resize).observe(canvas);
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) schedule();
    }).observe(canvas);
    if (Object.values(art).some((img) => !img.complete)) pendingArt.add(schedule);
    return schedule;
  }

  const fruit = [[-.20, .015], [.18, .012], [-.015, .04], [-.13, .155], [.12, .153],
    [-.31, .108], [.31, .107], [-.22, .238], [.22, .238], [.001, .23]];
  function sparks(ctx, x, y, size, age, tint) {
    if (age < 0 || age >= 1) return;
    ctx.save();
    ctx.globalAlpha = (1 - age) * .8;
    ctx.fillStyle = tint;
    for (let i = 0; i < 6; i++) {
      const angle = (i - 2.5) * .61;
      const force = .28 + i % 3 * .12;
      const xx = x + Math.sin(angle) * size * force * age;
      const yy = y - Math.cos(angle) * size * force * Math.sin(age * Math.PI * .82);
      ctx.beginPath();
      ctx.arc(xx, yy, Math.max(.65, size * .036 * (1 - age)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const viewpointFruit = [[.30, .78], [-.27, .58], [.13, .42], [-.08, .88], [.40, .36],
    [-.38, .22], [.32, .05], [-.23, .18], [.02, .12], [.04, .58]];
  const mix = (from, to, t) => from + (to - from) * t;
  const ease = (t) => { const value = clamp(t, 0, 1); return value * value * (3 - 2 * value); };

  function drawClimbingTrunk(ctx, centerAt, widthAt, tip, w, h, progress) {
    const material = art.bark.naturalWidth ? art.bark : art.trunk;
    if (!material.naturalWidth) return;
    const fullTexture = material === art.bark;
    const textureLeft = fullTexture ? 0 : material.naturalWidth * .405;
    const textureWidth = material.naturalWidth * (fullTexture ? 1 : .18);
    const textureTop = fullTexture ? 0 : material.naturalHeight * .37;
    const textureHeight = material.naturalHeight * (fullTexture ? 1 : .26);
    const rows = 30;
    const edge = (depth, sign) => centerAt(depth) + sign * widthAt(depth) / 2;
    const length = h - tip;
    // Perspective compresses the bark rings near the crown. As height increases, each ring travels down.
    const texturePosition = (depth) => Math.log1p(4.1 * depth) * 1.21 - progress * 2.9;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(edge(0, -1), tip);
    for (let i = 1; i <= rows; i++) ctx.lineTo(edge(i / rows, -1), tip + length * i / rows);
    for (let i = rows; i >= 0; i--) ctx.lineTo(edge(i / rows, 1), tip + length * i / rows);
    ctx.closePath();
    ctx.clip();
    for (let i = 0; i < rows; i++) {
      const depth = i / rows;
      const next = (i + 1) / rows;
      const left = Math.min(edge(depth, -1), edge(next, -1));
      const right = Math.max(edge(depth, 1), edge(next, 1));
      const u = texturePosition(depth);
      const span = texturePosition(next) - u;
      const phase = u - Math.floor(u);
      const first = Math.min(span, 1 - phase);
      const height = length / rows;
      const firstHeight = height * first / span;
      const y = tip + depth * length;
      ctx.drawImage(material, textureLeft, textureTop + phase * textureHeight,
        textureWidth, first * textureHeight, left, y, right - left, firstHeight + .7);
      if (first < span) {
        ctx.drawImage(material, textureLeft, textureTop, textureWidth, (span - first) * textureHeight,
          left, y + firstHeight, right - left, height - firstHeight + .7);
      }
    }
    const shade = gradient(ctx, w * .13, tip, w * .9, h, [[0, '#2b170958'], [.39, '#ffce8015'], [.69, '#3a1c0718'], [1, '#22140793']]);
    ctx.fillStyle = shade;
    ctx.fillRect(0, tip, w, length);
    ctx.restore();
  }

  function drawFirstPerson(ctx, w, h, now, scene) {
    const { progress, side, atCrown, tremor, total, fallen, falling } = scene;
    const approach = ease((progress - .21) / .79);
    const arrive = ease((progress - .57) / .43);
    const x = w * (.515 + side * .019 * (1 - arrive));
    const tip = h * mix(.155, .315, approach);
    const widthAt = (depth) => w * mix(mix(.04, .25, arrive), mix(1.08, .96, arrive), depth ** .91);
    const centerAt = (depth) => x + w * (.023 * depth - .032 * Math.sin(depth * Math.PI));
    const crownWidth = Math.min(w * mix(.44, 1.65, approach), h * 1.46);
    const crown = art.upCrown.naturalWidth ? art.upCrown : art.crown;
    drawClimbingTrunk(ctx, centerAt, widthAt, tip, w, h, progress);
    paint(ctx, crown, x, tip + h * .01, crownWidth, { ay: .62 });
    const fruitSize = w * mix(.035, total > 6 ? .206 : .235, approach);
    const heldSize = w * .36;
    const passage = w * mix(.20, .81, approach);
    const hang = h * mix(.06, .235, approach);
    const justReleased = falling.at(-1);
    const releaseAge = justReleased ? now - justReleased.time : Infinity;
    const hold = atCrown ? arrive * ease((releaseAge - 105) / 235) : 0;
    const pose = (index) => {
      const [horizontal, vertical] = viewpointFruit[index];
      return { x: x + horizontal * passage, y: tip + vertical * hang };
    };
    const cluster = viewpointFruit.slice(fallen, total).map((_, i) => {
      const index = fallen + i;
      const neutral = pose(index);
      const size = i === 0 ? mix(fruitSize, heldSize, hold) : fruitSize;
      const lever = size * .77;
      const swing = tremor * hold * (i === 0 ? .28 : (i % 2 ? -.048 : .034));
      const stem = neutral.y - lever;
      return { ...neutral, index, size, swing, stem, pivotX: neutral.x,
        x: neutral.x - Math.sin(swing) * lever, y: stem + Math.cos(swing) * lever };
    });
    for (const nut of cluster) {
      ctx.beginPath();
      ctx.moveTo(x, tip + h * .012);
      ctx.quadraticCurveTo(nut.pivotX, nut.stem - h * .014, nut.pivotX, nut.stem);
      ctx.lineTo(nut.x + Math.sin(nut.swing) * nut.size * .54, nut.y - Math.cos(nut.swing) * nut.size * .54);
      ctx.lineCap = 'round';
      ctx.lineWidth = w * mix(.003,.011,arrive);
      ctx.strokeStyle = '#74613a';
      ctx.stroke();
    }
    function drawNut(nut) {
      paint(ctx, art.coconut, nut.x, nut.y, nut.size, { angle: nut.swing + (nut.index % 3 - 1) * .12 });
    }
    for (const nut of cluster.slice(1).sort((a, b) => a.y - b.y)) drawNut(nut);
    const handWidth = Math.min(w * .232, h * .30);
    const reach = .107 * (1 - .52 * arrive);
    const leftY = h * (mix(.743, .635, approach) + reach * side);
    const rightY = h * (mix(.754, .602, approach) - reach * side);
    const treeGrip = (y, sign) => {
      const depth = clamp((y - tip) / (h - tip), 0, 1);
      return centerAt(depth) + sign * Math.max(0, widthAt(depth) / 2 - handWidth * .19);
    };
    const leftX = treeGrip(leftY, -1);
    softShadow(ctx, leftX + handWidth * .27, leftY + handWidth * .14, handWidth * .41, handWidth * .15);
    paint(ctx, art.grip, leftX, leftY, handWidth, { ax: .78, ay: .20, forearmTo: h, angle: side * .035 * (1 - arrive) });
    const activeFruit = cluster[0];
    if (activeFruit) drawNut(activeFruit);
    const released = falling.filter((item) => {
      const age = (now - item.time) / 640;
      if (age >= 1) return false;
      const start = item.start || { ...pose(item.index), size: heldSize, swing: 0 };
      paint(ctx, art.coconut, start.x + start.swing * w * .26 * age,
        start.y + h * .94 * age ** 2, start.size, { angle: start.swing + age * 2.8 });
      return true;
    });

    const rightX = treeGrip(rightY, 1);
    if (atCrown) {
      const start = justReleased?.start;
      const withdraw = ease(releaseAge / 105);
      const restX = start ? mix(start.x + start.size * .41, rightX, withdraw) : rightX;
      const restY = start ? mix(start.y + start.size * .14, rightY, withdraw) : rightY;
      const gripX = activeFruit ? mix(restX, activeFruit.x + activeFruit.size * .38, hold) : restX;
      const gripY = activeFruit ? mix(restY, activeFruit.y + activeFruit.size * .13, hold) : restY;
      paint(ctx, art.cup, gripX, gripY, handWidth, {
        ax: .23, ay: .27, angle: (activeFruit?.swing || 0) * .96, forearmTo: h + handWidth * .15, forearmDrift: w * .15,
      });
    } else {
      softShadow(ctx, rightX - handWidth * .22, rightY + handWidth * .14, handWidth * .41, handWidth * .15);
      paint(ctx, art.grip, rightX, rightY, handWidth, { ax: .78, ay: .20, forearmTo: h, flip: -1, angle: side * .035 });
    }
    return { released, activeFruit };
  }

  function climb(canvas, compact = false) {
    let state = { progress: 0, total: 5, fallen: 0, side: 0, color: colors[0], shown: !compact, depth: 0, course: 0 };
    let progress = 0, side = 0, lastShake = -Infinity, lastCrown = -Infinity, victoryAt = null, falling = [];
    let activeFruit, coconutPov;
    let first = true;

    const request = createCanvas(canvas, (ctx, w, h, now, dt) => {
      const tween = reduced ? 1 : 1 - Math.exp(-dt * 21);
      progress += (state.progress - progress) * tween;
      side += (state.side - side) * tween;
      const sinceShake = now - lastShake;
      const tremor = reduced || sinceShake >= 270 ? 0 : (1 - sinceShake / 270) * Math.sin(sinceShake / 23);
      if (state.firstPerson && !state.done) {
        if (coconutPov === undefined) {
          try { coconutPov = window.createCoconutPov?.(art, paint) ?? null; }
          catch { coconutPov = null; }
        }
        const view = { ...state, progress, side, tremor, falling };
        const scene = coconutPov?.(ctx, w, h, now, view) ?? drawFirstPerson(ctx, w, h, now, view);
        falling = scene.released;
        activeFruit = scene.activeFruit;
        return falling.length > 0 || (!reduced && sinceShake < 270) ||
          Math.abs(state.progress - progress) > .001 || Math.abs(state.side - side) > .01;
      }
      const depth = state.depth;
      const perspective = compact ? 1 - depth * .12 : 1 + progress * .07;
      const foot = h * (compact ? .966 - depth * .095 - state.course * .092 : .872 + progress * .094);
      const tip = h * (compact ? .125 + depth * .12 : .24 - progress * .028);
      const trunkX = w * (compact ? .5 : .51 + progress * .018);
      const treeWidth = Math.min(w * (compact ? 1 : 1.08), h * (compact ? .35 : .50)) * perspective;
      const trunkWidth = Math.min(w * (compact ? .26 : .29), h * .19) * perspective;
      const character = Math.min(w * (compact ? .55 : .263), h * (compact ? .18 : .22)) * perspective;
      const fruitSize = Math.max(4, treeWidth * (state.total > 6 ? .095 : .142));
      const crownX = trunkX + tremor * treeWidth * .028;
      const crownTop = tip + treeWidth * .015;

      palmShadow(ctx, trunkX, foot, treeWidth, compact ? .62 : .77);
      softShadow(ctx, trunkX, foot, treeWidth * .34, Math.max(4, treeWidth * .058), .79);
      paint(ctx, art.trunk, trunkX, foot + treeWidth * .02, trunkWidth,
        { ay: 1, height: foot - tip + treeWidth * .048 });
      paint(ctx, art.crown, crownX, crownTop, treeWidth, { ay: .78, height: treeWidth * .71, angle: tremor * .055 });

      const cluster = fruit.slice(state.fallen, state.total).map(([x, y], index) => ({
        x: crownX + x * treeWidth + tremor * fruitSize * .17,
        y: tip + (y + .032) * treeWidth,
        index: state.fallen + index,
      }));
      for (const nut of cluster) {
        ctx.beginPath();
        ctx.moveTo(crownX, tip - treeWidth * .026);
        ctx.quadraticCurveTo(nut.x, tip - treeWidth * .035, nut.x, nut.y - fruitSize * .26);
        ctx.lineWidth = Math.max(1, treeWidth * .01);
        ctx.strokeStyle = '#806b35';
        ctx.stroke();
      }
      for (const nut of cluster.sort((a, b) => a.y - b.y)) {
        paint(ctx, art.coconut, nut.x, nut.y, fruitSize,
          { angle: (nut.index % 3 - 1) * .31 + tremor * .1 });
      }

      if (state.shown && state.progress === 0 && progress < .008) {
        const x = trunkX - trunkWidth * .63;
        softShadow(ctx, x, foot + 2, character * .46, character * .09, .73);
        paint(ctx, dressed('ready', state.color), x, foot, character, { ay: .98 });
      } else if (state.shown) {
        const groundGrip = foot - character * .865;
        const topGrip = Math.min(groundGrip - h * .11, tip + character * .11);
        const gripY = groundGrip + (topGrip - groundGrip) * progress;
        const flip = state.side > 0 ? -1 : state.side < 0 ? 1 : side > 0 ? -1 : 1;
        const gripX = trunkX + side * trunkWidth * .31 + tremor * character * .029;
        if (state.done) {
          if (victoryAt === null) victoryAt = now;
          const elapsed = now - victoryAt;
          const x = compact ? trunkX : w * .5;
          const floor = compact ? tip + character : foot;
          const scale = character * (compact ? 1.24 : 1.59);
          softShadow(ctx, x, floor, scale * .52, scale * .11, .76);
          paint(ctx, gorilla(elapsed, state.color), x, floor, scale, { ay: .98 });
          if (!reduced) sparks(ctx, x, floor - scale * .42, scale * .65, elapsed / 480, '#fff0ac');
        } else {
          softShadow(ctx, trunkX, gripY + character * .21, trunkWidth * .43, character * .38, .47);
          paint(ctx, dressed('climb', state.color), gripX, gripY, character, { ax: .845, ay: .23, flip, angle: tremor * .05 });
        }
      }

      falling = falling.filter((item) => {
        const age = (now - item.time) / 720;
        if (age > 1.22) return false;
        const [xx, yy] = fruit[item.index];
        const offset = (item.index % 2 ? 1 : -1) * treeWidth * .22;
        const y0 = tip + (yy + .032) * treeWidth;
        const px = trunkX + xx * treeWidth + offset * age;
        const py = y0 + (foot - y0) * age * age;
        if (py < foot) {
          softShadow(ctx, px, foot, fruitSize, fruitSize * .18, age * .45);
          paint(ctx, art.coconut, px, py, fruitSize, { angle: age * 7.2 });
        } else {
          sparks(ctx, px, foot, fruitSize * 1.6, (age - 1) / .22, '#ffe7aa');
        }
        return true;
      });
      if (!compact) {
        ctx.save();
        ctx.filter = 'brightness(.59) saturate(.89) blur(2px)';
        ctx.globalAlpha = .88;
        paint(ctx, art.crown, -w * .065, h * .979, w * .43, { angle: -.36, ay: .42 });
        paint(ctx, art.crown, w * 1.08, h * .961, w * .46, { angle: .36, ay: .44 });
        ctx.restore();
      }
      if (!compact && !reduced) sparks(ctx, trunkX, tip + character * .35, character * .50, (now - lastCrown) / 440, '#effcae');

      return falling.length > 0 || (!reduced && (sinceShake < 270 || now - lastCrown < 440 || (victoryAt !== null && now - victoryAt < celebrationMs))) ||
        Math.abs(state.progress - progress) > .001 || Math.abs(state.side - side) > .01;
    });

    return {
      update(next, options = {}) {
        const now = performance.now();
        const reset = options.reset || first || state.total !== next.total;
        const changed = Object.keys(next).some((key) => next[key] !== state[key]);
        if (reset) {
          falling = [];
          progress = next.progress;
          side = next.side;
          activeFruit = undefined;
          lastShake = lastCrown = -Infinity;
          victoryAt = null;
        } else if (!reduced) {
          for (let i = state.fallen; i < next.fallen; i++) {
            falling.push({ index: i, time: now, start: activeFruit?.index === i ? activeFruit : undefined });
          }
          if (state.progress < 1 && next.progress === 1) lastCrown = now;
          if (!next.firstPerson && state.fallen < next.fallen) lastShake = now;
        }
        if (!next.done) victoryAt = null;
        first = false;
        state = next;
        if (changed) request();
      },
      hit() { lastShake = performance.now(); request(); }
    };
  }

  function portrait(canvas, value, scarf, pose = 'cheer') {
    const tint = scarfColor(scarf, value);
    let started = null;
    createCanvas(canvas, (ctx, w, h, time) => {
      if (started === null) started = time;
      const size = Math.min(w, h);
      const elapsed = time - started;
      ellipse(ctx, w * .5, h * .51, size * .443, size * .443, '#152d28d9', tint, Math.max(1, size * .018));
      softShadow(ctx, w * .51, h * .822, size * .32, size * .073, .65);
      const asset = pose === 'gorilla' ? gorilla(elapsed, tint) : dressed(pose, tint);
      paint(ctx, asset, w * .51, h * .85, size * (pose === 'gorilla' ? .83 : .71), { ay: .98 });
      return pose === 'gorilla' && !reduced && elapsed < celebrationMs;
    });
  }

  window.ArcadeArt = { climb, portrait, scarfColor };
})();
