/* The bean drum: a window into the roaster, drawn from the same times as the figures.
   Decoration only. The timer works without it, and it never changes a time.

   Each bean is two circles held a fixed distance apart, so tumbling and rolling come
   from the collisions. Its color follows the marks and the clock, not a measurement. */

window.createBeanDrum = function(box, clock) {
  var canvas = box.querySelector("canvas");
  var toggle = box.querySelector("button");
  var context = canvas.getContext && canvas.getContext("2d");

  var STEP = 1 / 240;
  var STEPS_PER_FRAME_LIMIT = 12;  // after a stall, skip time rather than race to catch up
  var CRACK_SPREAD = 25 * 1000;    // the beans don't all crack at once
  var TOP_JUMP = 330;
  var SLOW_FRAME = 9;
  var DOOR_TIME = 0.35;
  var PAUSED_KEY = "coffeeRoastingTimer.drumPaused.v1";

  var GREEN = [147, 167, 103];
  var PALE = [184, 184, 104];
  var YELLOW = [222, 180, 82];
  var TAN = [181, 122, 62];
  var BROWN = [150, 93, 52];
  var DARK = [104, 62, 36];

  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var roast = { start: 0, yellow: 0, firstCrack: 0, drop: 0 };
  var beans = [];
  var flecks = [];
  var width = 0;
  var height = 0;
  var unit = 1;       // bean size relative to a phone
  var radius = 0;     // of the drum, much of which is outside the window
  var centerY = 0;
  var turn = 0;       // how far the drum has turned, in radians
  var speed = 0;      // of the drum wall, in pixels per second
  var emptied = false;
  var sinceDrop = 0;
  var work = 0;       // recent milliseconds of work per frame
  var skipped = false;
  var sinceLook = 0;
  var resting = false;
  var awakeFor = 0;
  var frame = 0;
  var slowTimer = 0;
  var lastFrame = 0;
  var leftover = 0;
  var visible = true;
  var paused = false;

  if (!context) {
    box.hidden = true;
    return null;
  }

  try {
    paused = localStorage.getItem(PAUSED_KEY) === "1";
  } catch (e) {
    // Not remembered, which only means pressing Pause again next time.
  }

  function isRunning() {
    return !!roast.start && !roast.drop;
  }

  function isStill() {
    return paused || reducedMotion.matches;
  }

  /* Setup */

  function measure() {
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    var oldWidth = width;
    var oldHeight = height;
    var rise;

    if (!box.clientWidth || !box.clientHeight) {
      return false;
    }
    if (box.clientWidth === width && box.clientHeight === height && canvas.width === Math.round(width * ratio)) {
      return true;
    }

    width = box.clientWidth;
    height = box.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    unit = Math.max(11, Math.min(28, height * 0.145)) / 18;
    rise = height * 0.82;
    radius = (width * width / 4 + rise * rise) / (2 * rise);
    centerY = height - 5 * unit - radius;

    if (Math.abs(beans.length - beanCount()) > beans.length * 0.2) {
      makeBeans();
      settle();
    } else {
      stretchBeans(width / oldWidth, height / oldHeight);
    }
    return true;
  }

  // A small change of size must not start the beans over in the middle of a roast.
  function stretchBeans(x, y) {
    beans.forEach(function(bean) {
      ["ax", "px", "bx", "qx"].forEach(function(key) {
        bean[key] *= x;
      });
      ["ay", "py", "by", "qy"].forEach(function(key) {
        bean[key] *= y;
      });
    });
  }

  function beanCount() {
    return Math.round(Math.max(30, Math.min(80, width * height * 0.24 / (165 * unit * unit))));
  }

  function makeBeans() {
    var count = beanCount();
    var i;

    beans = [];
    flecks = [];
    for (i = 0; i < count; i++) {
      beans.push({
        seenX: 0, seenY: 0,
        ax: 0, ay: 0, px: 0, py: 0,   // one end, now and a step ago
        bx: 0, by: 0, qx: 0, qy: 0,   // the other end
        size: 0.92 + 0.16 * Math.random(),
        shade: 0.86 + 0.2 * Math.random(),
        pace: Math.random() * 2 - 1,  // a little ahead of or behind the others in color
        crackDelay: CRACK_SPREAD * Math.pow(i / count, 1.7),
        cracked: 0,
        color: null,
        landed: false
      });
    }
  }

  // Beans rain in from above the window.
  function pourIn() {
    beans.forEach(function(bean, i) {
      var angle = Math.random() * Math.PI;
      var x = width * (0.3 + 0.4 * Math.random());
      var y = -12 * unit - i * height * 0.028;

      placeBean(bean, x, y, angle);
      bean.landed = emptied;
      bean.color = null;
      bean.cracked = crackOf(bean) ? 1 : 0;
    });
  }

  function placeBean(bean, x, y, angle) {
    var half = 3 * unit * bean.size;

    bean.ax = bean.px = x - Math.cos(angle) * half;
    bean.ay = bean.py = y - Math.sin(angle) * half;
    bean.bx = bean.qx = x + Math.cos(angle) * half;
    bean.by = bean.qy = y + Math.sin(angle) * half;
  }

  // Skips ahead to where the beans come to rest, for a first view with nothing moving.
  function settle() {
    var i;

    emptied = !!roast.drop;
    sinceDrop = emptied ? 10 : 0;
    speed = 0;
    pourIn();
    for (i = 0; i < 720; i++) {
      step();
    }
    speed = targetSpeed();
  }

  /* Motion */

  function targetSpeed() {
    return isRunning() ? 105 * unit : 0;
  }

  function step() {
    var gravity = 900 * unit * STEP * STEP;
    var i, bean, pass, other;

    for (i = 0; i < beans.length; i++) {
      bean = beans[i];
      moveEnd(bean, "ax", "ay", "px", "py", gravity);
      moveEnd(bean, "bx", "by", "qx", "qy", gravity);
      if (emptied && !bean.landed && Math.min(bean.ay, bean.by) > height + 14 * unit) {
        catchInTray(bean);
      }
    }

    for (pass = 0; pass < 2; pass++) {
      for (i = 0; i < beans.length; i++) {
        for (other = i + 1; other < beans.length; other++) {
          collide(beans[i], beans[other]);
        }
      }
      for (i = 0; i < beans.length; i++) {
        keepShape(beans[i]);
        contain(beans[i], "ax", "ay", "px", "py");
        contain(beans[i], "bx", "by", "qx", "qy");
      }
    }
    turn += speed * STEP / radius;
  }

  function moveEnd(bean, x, y, oldX, oldY, gravity) {
    var dx = (bean[x] - bean[oldX]) * 0.997;
    // No bean leaves the pile faster than a crack would throw it.
    var dy = Math.max(-TOP_JUMP * unit * STEP, (bean[y] - bean[oldY]) * 0.997);

    bean[oldX] = bean[x];
    bean[oldY] = bean[y];
    bean[x] += dx;
    bean[y] += dy + gravity;
  }

  // The view follows the beans down: out through the drum floor, in above the tray.
  function catchInTray(bean) {
    var fall = height + 40 * unit;
    var toX = width * (0.06 + 0.88 * Math.random()) - bean.ax;

    bean.ay -= fall;
    bean.py -= fall;
    bean.by -= fall;
    bean.qy -= fall;
    bean.ax += toX;
    bean.px += toX;
    bean.bx += toX;
    bean.qx += toX;
    bean.landed = true;
  }

  function thickness(bean) {
    return 6 * unit * bean.size * (1 + 0.14 * bean.cracked);
  }

  function collide(one, two) {
    var reach = thickness(one) + thickness(two);
    var span = reach + 13 * unit;

    if (one.landed !== two.landed || Math.abs(one.ax - two.ax) > span || Math.abs(one.ay - two.ay) > span) {
      return;
    }
    pushApart(one, "ax", "ay", "px", "py", two, "ax", "ay", "px", "py", reach);
    pushApart(one, "ax", "ay", "px", "py", two, "bx", "by", "qx", "qy", reach);
    pushApart(one, "bx", "by", "qx", "qy", two, "ax", "ay", "px", "py", reach);
    pushApart(one, "bx", "by", "qx", "qy", two, "bx", "by", "qx", "qy", reach);
  }

  // Most of the push is taken as a shift, not as speed, or crowded beans would shoot out.
  function pushApart(one, x1, y1, oldX1, oldY1, two, x2, y2, oldX2, oldY2, reach) {
    var dx = two[x2] - one[x1];
    var dy = two[y2] - one[y1];
    var square = dx * dx + dy * dy;
    var distance, push;

    if (square >= reach * reach || square === 0) {
      return;
    }
    distance = Math.sqrt(square);
    push = (reach - distance) / distance * 0.4;
    one[x1] -= dx * push;
    one[y1] -= dy * push;
    two[x2] += dx * push;
    two[y2] += dy * push;
    push *= 0.7;
    one[oldX1] -= dx * push;
    one[oldY1] -= dy * push;
    two[oldX2] += dx * push;
    two[oldY2] += dy * push;
  }

  function keepShape(bean) {
    var dx = bean.bx - bean.ax;
    var dy = bean.by - bean.ay;
    var distance = Math.sqrt(dx * dx + dy * dy) || 1;
    var fix = (distance - 6 * unit * bean.size) / distance / 2;

    bean.ax += dx * fix;
    bean.ay += dy * fix;
    bean.bx -= dx * fix;
    bean.by -= dy * fix;
  }

  function contain(bean, x, y, oldX, oldY) {
    var r = thickness(bean);
    var floor, dx, dy, distance, nx, ny, slip;

    if (emptied) {
      if (bean.landed) {
        floor = trayTop() - r;
        if (bean[y] > floor) {
          bean[y] = floor;
          bean[oldX] += (bean[x] - bean[oldX]) * 0.12;
        }
      }
    } else {
      dx = bean[x] - width / 2;
      dy = bean[y] - centerY;
      distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > radius - r && dy > 0) {
        nx = dx / distance;
        ny = dy / distance;
        bean[x] = width / 2 + nx * (radius - r);
        bean[y] = centerY + ny * (radius - r);
        // The turning wall drags what touches it.
        slip = (bean[x] - bean[oldX]) * ny - (bean[y] - bean[oldY]) * nx - speed * STEP;
        bean[oldX] += slip * ny * 0.1;
        bean[oldY] -= slip * nx * 0.1;
      }
      if (speed > 1) {
        liftWithVanes(bean, x, y, oldX, oldY, r);
      }
    }

    if (bean[x] < r) {
      bean[x] = bean[oldX] = r;
    } else if (bean[x] > width - r) {
      bean[x] = bean[oldX] = width - r;
    }
  }

  /* The vanes are the ribs that scoop beans up the wall. Angles run from straight down,
     increasing to the right, the way the drum turns. */

  function vaneSpacing() {
    return width * 0.42 / radius;
  }

  function vaneLength() {
    return 13 * unit;
  }

  function liftWithVanes(bean, x, y, oldX, oldY, r) {
    var spacing = vaneSpacing();
    var dx = bean[x] - width / 2;
    var dy = bean[y] - centerY;
    var angle = Math.atan2(dx, dy);
    var vane = turn + Math.round((angle - turn) / spacing) * spacing;
    var sin = Math.sin(vane);
    var cos = Math.cos(vane);
    var along = Math.max(radius - vaneLength(), Math.min(radius, dx * sin + dy * cos));
    var gapX = dx - sin * along;
    var gapY = dy - cos * along;
    var distance = Math.sqrt(gapX * gapX + gapY * gapY);
    var reach = r + 1.5 * unit;

    if (distance < reach && distance > 0) {
      gapX *= (reach - distance) / distance;
      gapY *= (reach - distance) / distance;
      bean[x] += gapX;
      bean[y] += gapY;
      bean[oldX] += gapX * 0.7;
      bean[oldY] += gapY * 0.7;
    }
  }

  /* Roast progress */

  function crackOf(bean) {
    return !!roast.firstCrack && (roast.drop || clock()) - roast.firstCrack >= bean.crackDelay;
  }

  function mix(from, to, amount) {
    var t = Math.max(0, Math.min(1, amount));

    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
  }

  function targetColor(bean) {
    var now = roast.drop || clock();
    var minute = 60 * 1000;
    var drift = bean.pace * 0.12;
    var development;

    if (!roast.start) {
      return GREEN;
    }
    if (roast.firstCrack) {
      development = (now - roast.firstCrack) / Math.max(1, now - roast.start);
      return mix(BROWN, DARK, development / 0.25 + drift);
    }
    if (roast.yellow) {
      return mix(YELLOW, TAN, (now - roast.yellow) / (5 * minute) + drift);
    }
    return mix(GREEN, PALE, (now - roast.start) / (5 * minute) + drift);
  }

  function age(seconds) {
    var ease = seconds > 0 ? 1 - Math.exp(-seconds * 2.2) : 1;

    beans.forEach(function(bean) {
      var color = targetColor(bean);
      var cracks = crackOf(bean);

      bean.color = bean.color ? mix(bean.color, color, ease) : color;
      if (cracks && !bean.cracked && seconds > 0) {
        pop(bean);
      }
      if (cracks) {
        bean.cracked = seconds > 0 ? Math.min(1, bean.cracked + seconds * 5 + 0.01) : 1;
      } else {
        bean.cracked = 0;
      }
    });
    flecks = flecks.filter(function(fleck) {
      fleck.life -= seconds * 1.4;
      fleck.x += fleck.dx * seconds;
      fleck.y += fleck.dy * seconds;
      fleck.dy += 260 * unit * seconds;
      return fleck.life > 0;
    });
  }

  // A bean cracking: it jumps, spins and throws off a little chaff.
  function pop(bean) {
    var jump = (190 + 110 * Math.random()) * unit * STEP;
    var i, angle;

    if (roast.drop) {
      return;
    }
    bean.py += jump * (0.6 + 0.8 * Math.random());
    bean.qy += jump * (0.6 + 0.8 * Math.random());
    for (i = 0; i < 4; i++) {
      angle = -Math.PI * Math.random();
      flecks.push({
        x: (bean.ax + bean.bx) / 2,
        y: (bean.ay + bean.by) / 2,
        dx: Math.cos(angle) * 70 * unit,
        dy: Math.sin(angle) * 120 * unit,
        life: 1
      });
    }
  }

  /* Drawing */

  function trayTop() {
    var arrive = Math.max(0, Math.min(1, (sinceDrop - 0.25) / 0.45));

    return height - 9 * unit + Math.pow(1 - arrive, 3) * 40 * unit;
  }

  function rgb(color, brightness) {
    return "rgb(" + Math.round(Math.min(255, color[0] * brightness)) + "," +
      Math.round(Math.min(255, color[1] * brightness)) + "," + Math.round(Math.min(255, color[2] * brightness)) + ")";
  }

  function draw() {
    context.fillStyle = "#29211c";
    context.fillRect(0, 0, width, height);

    if (!emptied || sinceDrop < DOOR_TIME * 2) {
      drawDrum();
    }
    if (emptied) {
      drawTray();
    }
    beans.forEach(drawBean);
    context.fillStyle = "#ead9b5";
    flecks.forEach(function(fleck) {
      context.globalAlpha = Math.min(1, fleck.life * 1.6);
      context.fillRect(fleck.x, fleck.y, 1.8 * unit, 1.2 * unit);
    });
    context.globalAlpha = 1;
  }

  // At Drop the floor parts in the middle, and each half swings down from the side.
  function drawDrum() {
    var open = emptied ? Math.pow(Math.min(1, sinceDrop / DOOR_TIME), 2) * 1.3 : 0;

    drawWall(-1, open);
    drawWall(1, open);
  }

  function drawWall(side, open) {
    var edge = Math.asin(Math.min(1, width / 2 / radius));
    var hingeX = side < 0 ? 0 : width;
    var hingeY = centerY + Math.cos(edge) * radius;
    var spacing = vaneSpacing();
    var angle, inner, i;

    context.save();
    context.translate(hingeX, hingeY);
    context.rotate(-side * open);
    context.translate(-hingeX, -hingeY);

    context.fillStyle = "#6f6862";
    context.strokeStyle = "#a59d95";
    context.lineWidth = 1.5 * unit;
    context.beginPath();
    context.arc(width / 2, centerY, radius, Math.PI / 2, Math.PI / 2 - side * edge, side > 0);
    context.lineTo(hingeX, height + 2);
    context.lineTo(width / 2, height + 2);
    context.closePath();
    context.fill();
    context.beginPath();
    context.arc(width / 2, centerY, radius, Math.PI / 2, Math.PI / 2 - side * edge, side > 0);
    context.stroke();

    context.lineWidth = 3 * unit;
    context.lineCap = "round";
    for (i = Math.ceil((-edge - turn) / spacing); i * spacing + turn < edge; i++) {
      angle = i * spacing + turn;
      if (angle * side >= 0) {
        inner = radius - vaneLength();
        context.beginPath();
        context.moveTo(width / 2 + Math.sin(angle) * radius, centerY + Math.cos(angle) * radius);
        context.lineTo(width / 2 + Math.sin(angle) * inner, centerY + Math.cos(angle) * inner);
        context.stroke();
      }
    }
    context.restore();
  }

  function drawTray() {
    var top = trayTop();
    var x;

    context.fillStyle = "#6f6862";
    context.fillRect(0, top, width, height - top + 1);
    context.fillStyle = "#a59d95";
    context.fillRect(0, top, width, 1.5 * unit);
    context.fillStyle = "#29211c";
    for (x = 7 * unit; x < width; x += 14 * unit) {
      context.fillRect(x, top + 4 * unit, 7 * unit, 1.8 * unit);
    }
  }

  function drawBean(bean) {
    var x = (bean.ax + bean.bx) / 2;
    var y = (bean.ay + bean.by) / 2;
    var angle = Math.atan2(bean.by - bean.ay, bean.bx - bean.ax);
    var grown = unit * bean.size * (1 + 0.14 * bean.cracked);
    var long = 9 * grown;
    var short = 6.3 * grown;

    if (y < -long || y > height + long) {
      return;
    }

    // Lit from above, whichever way up the bean is.
    context.fillStyle = rgb(bean.color, 0.62 * bean.shade);
    context.beginPath();
    context.ellipse(x, y, long, short, angle, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = rgb(bean.color, bean.shade);
    context.beginPath();
    context.ellipse(x, y - 0.9 * grown, long * 0.88, short * 0.84, angle, 0, 2 * Math.PI);
    context.fill();

    context.save();
    context.translate(x, y - 0.5 * grown);
    context.rotate(angle);
    context.beginPath();
    context.moveTo(-long * 0.82, 0);
    context.bezierCurveTo(-long * 0.3, -short * 0.55, long * 0.3, short * 0.55, long * 0.82, 0);
    context.lineCap = "round";
    context.strokeStyle = rgb(bean.color, 0.42);
    context.lineWidth = (1.3 + 2.4 * bean.cracked) * grown;
    context.stroke();
    if (bean.cracked) {
      context.strokeStyle = "#ead9b5";
      context.lineWidth = 1.5 * bean.cracked * grown;
      context.stroke();
    }
    context.restore();
  }

  /* Running */

  // How far any bean has got since the last look, half a second ago.
  function moved() {
    return beans.reduce(function(most, bean) {
      var distance = Math.abs(bean.ax - bean.seenX) + Math.abs(bean.ay - bean.seenY);

      bean.seenX = bean.ax;
      bean.seenY = bean.ay;
      return Math.max(most, distance);
    }, 0);
  }

  function animate(time) {
    var seconds = Math.min(0.05, Math.max(0, (time - lastFrame) / 1000));
    var began = performance.now();
    var steps = 0;

    frame = 0;
    // A slow device draws every second frame: steady, and easier on its battery.
    skipped = work > SLOW_FRAME && !skipped;
    if (skipped) {
      wake();
      return;
    }
    lastFrame = time;
    leftover += seconds;
    speed += (targetSpeed() - speed) * (1 - Math.exp(-seconds * 2.5));
    if (emptied) {
      sinceDrop += seconds;
    }
    while (leftover >= STEP && steps < STEPS_PER_FRAME_LIMIT) {
      step();
      leftover -= STEP;
      steps++;
    }
    if (steps === STEPS_PER_FRAME_LIMIT) {
      leftover = 0;
    }
    age(seconds);
    draw();

    work += (performance.now() - began - work) * 0.05;
    awakeFor += seconds;
    sinceLook += seconds;
    if (sinceLook > 0.5) {
      sinceLook = 0;
      resting = !isRunning() && awakeFor > 2 && moved() < 1.5 * unit;
    }
    if (isRunning() || (!resting && awakeFor < 12)) {
      wake();
    }
  }

  function wake() {
    if (!frame && visible && !isStill()) {
      frame = requestAnimationFrame(animate);
    }
  }

  function start() {
    awakeFor = 0;
    sinceLook = 0;
    resting = false;
    if (!frame) {
      lastFrame = performance.now();
    }
    wake();
  }

  // Without motion, the beans lie still and only their color and cracks keep up.
  function drawStill() {
    age(0);
    draw();
  }

  function refresh() {
    clearInterval(slowTimer);
    if (!visible || !measure()) {
      return;
    }
    if (isStill()) {
      cancelAnimationFrame(frame);
      frame = 0;
      drawStill();
      if (isRunning()) {
        slowTimer = setInterval(drawStill, 1000);
      }
    } else {
      if (!beans[0].color) {
        drawStill();
      }
      start();
    }
  }

  function show(next, instantly) {
    var refill = (roast.drop && !next.drop) || (next.start !== roast.start && roast.drop);
    var empties = !roast.drop && next.drop;

    roast = next;
    if (!width) {
      refresh();
      return;
    }
    if (instantly || (isStill() && (refill || empties))) {
      settle();
    } else if (empties) {
      emptied = true;
      sinceDrop = 0;
    } else if (refill) {
      emptied = false;
      flecks = [];
      pourIn();
      age(0);
    }
    refresh();
  }

  function renderToggle() {
    toggle.setAttribute("aria-label", paused ? "Play bean animation" : "Pause bean animation");
    toggle.title = toggle.getAttribute("aria-label");
    toggle.classList.toggle("is-paused", paused);
    toggle.hidden = reducedMotion.matches;
  }

  toggle.addEventListener("click", function() {
    paused = !paused;
    try {
      localStorage.setItem(PAUSED_KEY, paused ? "1" : "0");
    } catch (e) {
      // See above.
    }
    renderToggle();
    refresh();
  });

  if (reducedMotion.addEventListener) {
    reducedMotion.addEventListener("change", function() {
      renderToggle();
      refresh();
    });
  }
  if (window.ResizeObserver) {
    new ResizeObserver(refresh).observe(box);
  } else {
    window.addEventListener("resize", refresh);
  }
  if (window.IntersectionObserver) {
    new IntersectionObserver(function(entries) {
      visible = entries[entries.length - 1].isIntersecting;
      refresh();
    }).observe(box);
  }

  renderToggle();
  return { show: show };
};
