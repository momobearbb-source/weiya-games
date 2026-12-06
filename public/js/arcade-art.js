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
    bearWhiteReady: '/img/bear-white-ready.webp',
    bearGrayReady: '/img/bear-gray-ready.webp',
    bearWhitePull: '/img/bear-white-pull.webp',
    bearGrayPull: '/img/bear-gray-pull.webp',
    bearWhiteWorry: '/img/bear-white-worry.webp',
    bearGrayWorry: '/img/bear-gray-worry.webp',
    bearWhiteWin: '/img/bear-white-win.webp',
    bearGrayWin: '/img/bear-gray-win.webp',
    cheer: '/img/hero-cheer.webp',
    crown: '/img/palm-crown.webp',
    trunk: '/img/palm-trunk.webp',
    coconut: '/img/coconut.webp',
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

  const coats = [
    { ready: art.bearWhiteReady, pull: art.bearWhitePull, worried: art.bearWhiteWorry, trophy: art.bearWhiteWin, tint: '#62dcc4' },
    { ready: art.bearGrayReady, pull: art.bearGrayPull, worried: art.bearGrayWorry, trophy: art.bearGrayWin, tint: '#ff986d' },
  ];

  function gradient(ctx, x0, y0, x1, y1, stops) {
    const fill = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((color, i) => fill.addColorStop(i / (stops.length - 1), color));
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

  function paint(ctx, asset, x, y, width, options = {}) {
    if (!asset) return;
    const nativeWidth = asset.naturalWidth ?? asset.width;
    const nativeHeight = asset.naturalHeight ?? asset.height;
    if (!nativeWidth) return;
    const { ax = .5, ay = .5, flip = 1, angle = 0, height = width * nativeHeight / nativeWidth } = options;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(flip, 1);
    ctx.drawImage(asset, -width * ax, -height * ay, width, height);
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

  const fruit = [[-.09, .00], [.045, .02], [-.018, .075], [-.15, .061], [.115, .065],
    [-.115, .11], [.075, .125], [-.05, .16], [.013, .17], [.159, .11]];
  const groundHorizon = .83;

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

  function climb(canvas, compact = false) {
    let state = { progress: 0, total: 5, fallen: 0, side: 0, color: colors[0], shown: !compact };
    let progress = 0, side = 0, lastShake = -Infinity, lastCrown = -Infinity, victoryAt = null, falling = [];
    let first = true;

    const request = createCanvas(canvas, (ctx, w, h, now, dt) => {
      const tween = reduced ? 1 : 1 - Math.exp(-dt * 21);
      progress += (state.progress - progress) * tween;
      side += (state.side - side) * tween;
      const sinceShake = now - lastShake;
      const tremor = reduced || sinceShake >= 270 ? 0 : (1 - sinceShake / 270) * Math.sin(sinceShake / 23);
      const artHeight = Math.max(h, w / 1.5);
      const ground = compact ? h * .93 : artHeight * groundHorizon - (artHeight - h) * .63;
      const foot = compact ? ground : Math.min(h * .94, ground + h * .055);
      const tip = h * (compact ? .19 : .325);
      const trunkX = w * (compact ? .5 : .52);
      const treeWidth = Math.min(w * (compact ? .95 : .93), (tip - h * .055) / .54);
      const trunkWidth = Math.min(w * (compact ? .19 : .175), h * .16);
      const character = Math.min(w * (compact ? .72 : .435), h * (compact ? .24 : .35));
      const fruitSize = Math.max(4, treeWidth * (state.total > 6 ? .063 : .078));
      const crownX = trunkX + tremor * treeWidth * .028;
      const crownTop = tip + treeWidth * .015;

      softShadow(ctx, trunkX, foot, treeWidth * .40, Math.max(4, treeWidth * .061), .62);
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
        const gripX = trunkX + side * trunkWidth * .24 + tremor * character * .029;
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
          lastShake = lastCrown = -Infinity;
          victoryAt = null;
        } else if (!reduced) {
          for (let i = state.fallen; i < next.fallen; i++) falling.push({ index: i, time: now });
          if (state.progress < 1 && next.progress === 1) lastCrown = now;
          if (state.fallen < next.fallen) lastShake = now;
        }
        if (!next.done) victoryAt = null;
        first = false;
        state = next;
        if (changed) request();
      },
      hit() { lastShake = performance.now(); request(); }
    };
  }

  function cord(ctx, left, right, y, slack, thickness) {
    const curve = (offset) => {
      ctx.beginPath();
      ctx.moveTo(left, y + offset);
      ctx.quadraticCurveTo((right + left) / 2, y + offset + slack, right, y + offset);
    };
    ctx.lineCap = 'round';
    ctx.lineWidth = thickness + 2;
    ctx.strokeStyle = '#1f1915';
    curve(1.5);
    ctx.stroke();
    ctx.lineWidth = thickness;
    ctx.strokeStyle = gradient(ctx, 0, y - thickness / 2, 0, y + thickness / 2, ['#fff1bf', '#d3a671', '#8c5a36', '#523321']);
    curve(0);
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([thickness * .24, thickness * .52]);
    ctx.strokeStyle = '#603a256b';
    ctx.lineWidth = thickness * .52;
    curve(.25);
    ctx.stroke();
    ctx.restore();
  }

  function flag(ctx, x, y, size, motion) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(motion);
    ctx.beginPath();
    ctx.moveTo(-size * .49, -size * .55);
    ctx.quadraticCurveTo(0, -size * .68, size * .49, -size * .55);
    ctx.lineTo(size * .49, size * .77);
    ctx.lineTo(0, size * .58);
    ctx.lineTo(-size * .49, size * .77);
    ctx.closePath();
    ctx.fillStyle = gradient(ctx, -size * .3, -size, size * .7, size, ['#fff3bd', '#dda75d', '#965a32']);
    ctx.fill();
    ctx.strokeStyle = '#ffe4a8';
    ctx.lineWidth = Math.max(1, size * .045);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -size * .32);
    ctx.lineTo(size * .16, -size * .025);
    ctx.lineTo(0, size * .27);
    ctx.lineTo(-size * .16, -size * .025);
    ctx.closePath();
    ctx.fillStyle = '#fff0b7';
    ctx.fill();
    ctx.restore();
  }

  function sweat(ctx, x, y, size, dir, now, pressure) {
    const radius = Math.max(2, size * .021);
    for (let i = 0; i < 3; i++) {
      const age = reduced ? .28 + i * .14 : ((now + i * 146) % 600) / 600;
      const xx = x - dir * size * (.075 + age * .16 + i * .02);
      const yy = y - size * .04 + age * age * size * .28 - i * radius;
      ctx.save();
      ctx.translate(xx, yy);
      ctx.rotate(dir * -.54);
      ctx.globalAlpha = (1 - age) * (.77 + pressure * .23);
      ctx.beginPath();
      ctx.moveTo(0, -radius * 1.7);
      ctx.quadraticCurveTo(radius * 1.7, .8 * radius, 0, radius);
      ctx.quadraticCurveTo(-radius * 1.7, .8 * radius, 0, -radius * 1.7);
      ctx.fillStyle = gradient(ctx, -radius, 0, radius, 0, ['#f1ffff', '#82daf2', '#3e96c1']);
      ctx.fill();
      ctx.restore();
    }
  }

  function arena(canvas, compact = false) {
    let state = { pos: 0, left: 0, right: 0, active: false, victor: null };
    let displayedPos = 0, hitAt = -Infinity, hitSide = 0;
    const request = createCanvas(canvas, (ctx, w, h, now, dt) => {
      const pos = clamp(state.pos, -1, 1);
      displayedPos += (pos - displayedPos) * (reduced ? 1 : 1 - Math.exp(-dt * 10));
      const timeAfterHit = now - hitAt;
      const impulse = reduced ? 0 : Math.max(0, 1 - timeAfterHit / 170);
      const wave = state.active && !reduced ? Math.sin(now / 136) : 0;
      const camera = compact ? .60 : .58;
      const artHeight = Math.max(h, w / 1.5);
      const floor = artHeight * .587 - (artHeight - h) * camera + h * .146;
      const size = Math.min(w * (compact ? .34 : .22), h * (compact ? .47 : .48));
      const shift = displayedPos * .125;
      const center = w * (.5 - shift);
      const frontGap = w * (compact ? .193 : .155);
      const ropeY = floor - size * .49;
      const slack = size * (state.active ? .017 + wave * .007 + impulse * .011 : .027);
      const stripe = w * .22;
      if (state.victor === 0 || state.victor === 1) {
        const scale = Math.min(w * .65, h * .56);
        const coat = coats[state.victor];
        softShadow(ctx, w * .5, floor + size * .11, scale * .46, scale * .09, .73);
        paint(ctx, coat.trophy, w * .5, floor + size * .11, scale, { ay: .98 });
        return false;
      }

      for (let i = -1; i <= 1; i++) {
        const x = w * .5 + i * stripe;
        ctx.beginPath();
        ctx.moveTo(x, floor - size * .42);
        ctx.lineTo(x, Math.min(h * .94, floor + size * .29));
        ctx.strokeStyle = i ? '#ffedb842' : '#fff0c98f';
        ctx.lineWidth = i ? 1 : 2;
        ctx.stroke();
        ellipse(ctx, x, floor + size * .25, 3, 2, i ? '#edd095' : '#fff0bc');
      }

      const groups = [
        { count: state.left, dir: 1, coat: coats[0], pressure: -displayedPos, first: center - frontGap },
        { count: state.right, dir: -1, coat: coats[1], pressure: displayedPos, first: center + frontGap }
      ];
      const players = [];
      for (const [index, group] of groups.entries()) {
        const n = Math.min(group.count, compact ? 2 : 3);
        const step = Math.min(w * .095, size * .56);
        for (let i = n - 1; i >= 0; i--) {
          const tone = i > 0 ? size * (1 - .075 * i) : size;
          const activity = (index === hitSide ? impulse : 0) + wave * .33;
          const x = clamp(group.first - group.dir * (i * step + activity * size * .044), tone * .32, w - tone * .32);
          const y = floor - i * size * .075;
          players.push({ x, y, size: tone, dir: group.dir, coat: group.coat, pressure: group.pressure, i, activity });
          softShadow(ctx, x, y - tone * .015, tone * .48, tone * .082, .78);
          if (i === 0) {
            ctx.globalAlpha = state.active ? .72 : .40;
            ellipse(ctx, x, y + tone * .019, tone * .34, tone * .056, '#111f20b6', group.coat.tint, Math.max(1.2, tone * .014));
            ctx.globalAlpha = 1;
            if (state.active) sparks(ctx, x - group.dir * tone * .26, y, tone * .37, timeAfterHit / 225, '#f8cf8e');
          }
        }
      }

      if (players.length) {
        const ropeL = Math.min(center - frontGap * .23, ...players.map((p) => p.x));
        const ropeR = Math.max(center + frontGap * .23, ...players.map((p) => p.x));
        cord(ctx, ropeL, ropeR, ropeY, slack, Math.max(4, size * .056));
        for (const actor of players) {
          const { x, y, dir, i, activity, pressure, coat } = actor;
          const pulling = state.active || state.gripping;
          const worried = state.active && pressure > .14;
          const asset = pulling ? (worried && coat.worried.naturalWidth ? coat.worried : coat.pull) : coat.ready;
          const grip = pulling && i === 0;
          const anchorY = grip ? ropeY : y;
          const ay = grip ? .51 : .98;
          const width = actor.size * (pulling ? 1 : .70);
          const h = width * asset.naturalHeight / asset.naturalWidth;
          const angle = reduced ? 0 : -dir * activity * .040;
          paint(ctx, asset, x, anchorY, width, { ax: .52, ay, flip: dir, angle });
          if (worried) sweat(ctx, x - dir * actor.size * .18, anchorY + h * (.29 - ay), actor.size, dir, now, pressure);
        }
        flag(ctx, center, ropeY + slack * .46, Math.max(15, Math.min(w * .049, size * .34)), wave * .05 + impulse * .10);
      }

      return state.active && !reduced || impulse > 0 || Math.abs(pos - displayedPos) > .003;
    });
    return {
      update(next) {
        const changed = Object.keys(next).some((key) => next[key] !== state[key]);
        state = next;
        if (changed) request();
      },
      hit(side) { hitSide = side; hitAt = performance.now(); request(); }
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

  function trophy(canvas, team) {
    createCanvas(canvas, (ctx, w, h) => {
      const size = Math.min(w, h);
      softShadow(ctx, w * .5, h * .94, size * .40, size * .067, .69);
      paint(ctx, coats[team].trophy, w * .5, h * .93, size * .88, { ay: .98 });
      return false;
    });
  }

  window.ArcadeArt = { climb, arena, portrait, trophy, scarfColor };
})();
