import type { StationeryTheme } from "@/types/timeline";

export function buildTornPaperPath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  w: number,
  h: number,
  seed = 7,
  progress = 1
): void {
  const visH = Math.max(4, h * Math.max(0, Math.min(1, progress)));
  const bottom = top + visH;
  const steps = 18;
  const amp = Math.min(14, w * 0.032);

  ctx.beginPath();
  ctx.moveTo(left, top);
  // Top irregular tear
  for (let i = 1; i <= steps; i++) {
    const x = left + (w * i) / steps;
    const jitter = Math.sin(i * 2.7 + seed) * amp * 0.55 + Math.cos(i * 5.1) * amp * 0.35;
    ctx.lineTo(x, top + jitter);
  }
  // Right edge
  ctx.lineTo(left + w, bottom);
  // Bottom irregular tear
  for (let i = steps; i >= 0; i--) {
    const x = left + (w * i) / steps;
    const jitter = Math.cos(i * 3.1 + seed * 2) * amp * 0.65 + Math.sin(i * 6.3) * amp * 0.35;
    ctx.lineTo(x, bottom + jitter);
  }
  ctx.closePath();
}

export function drawCassettePlayerLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localTime: number,
  occasionLabel: string
): void {
  ctx.save();

  // Metallic deck housing
  const deckW = width * 0.86;
  const deckH = height * 0.44;
  const deckX = (width - deckW) * 0.5;
  const deckY = height * 0.28;

  const metalGrad = ctx.createLinearGradient(deckX, deckY, deckX, deckY + deckH);
  metalGrad.addColorStop(0, "#3A3640");
  metalGrad.addColorStop(0.5, "#252229");
  metalGrad.addColorStop(1, "#18151B");

  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 32;
  ctx.fillStyle = metalGrad;
  ctx.beginPath();
  ctx.roundRect(deckX, deckY, deckW, deckH, 22);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Metallic bezel highlight + brushed deck texture
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.03)";
  ctx.lineWidth = 1;
  for (let y = deckY + 10; y < deckY + deckH - 10; y += 6) {
    ctx.beginPath();
    ctx.moveTo(deckX + 12, y);
    ctx.lineTo(deckX + deckW - 12, y);
    ctx.stroke();
  }
  // Subtle VU-meter bars on upper-left of deck
  const vuX = deckX + deckW * 0.09;
  const vuY = deckY + deckH * 0.06;
  for (let b = 0; b < 6; b++) {
    const active = localTime >= 1.8 && b < 4 + Math.floor(Math.abs(Math.sin(localTime * 7 + b)) * 2);
    ctx.fillStyle = active ? (b >= 4 ? "#B79CED" : "#8E6FD4") : "rgba(255,255,255,0.12)";
    ctx.fillRect(vuX + b * 10, vuY, 6, 5);
  }
  ctx.restore();

  // Cassette bay window
  const bayW = deckW * 0.78;
  const bayH = deckH * 0.52;
  const bayX = (width - bayW) * 0.5;
  const bayY = deckY + deckH * 0.14;
  ctx.fillStyle = "#110F14";
  ctx.beginPath();
  ctx.roundRect(bayX, bayY, bayW, bayH, 12);
  ctx.fill();

  // Cassette sliding in (0 -> 1.8s)
  const slideP = Math.min(1, Math.max(0, (localTime - 0.35) / 1.15));
  const easedSlide = 1 - Math.pow(1 - slideP, 3);
  const cassY = bayY - (1 - easedSlide) * height * 0.22;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(bayX, bayY - height * 0.25, bayW, bayH + height * 0.25, 12);
  ctx.clip();

  const cassW = bayW * 0.92;
  const cassH = bayH * 0.88;
  const cassX = (width - cassW) * 0.5;
  const cassTop = cassY + (bayH - cassH) * 0.5;

  // Cassette body with corner screws
  ctx.fillStyle = "#2F2A34";
  ctx.beginPath();
  ctx.roundRect(cassX, cassTop, cassW, cassH, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  [
    [cassX + 10, cassTop + 10],
    [cassX + cassW - 10, cassTop + 10],
    [cassX + 10, cassTop + cassH - 10],
    [cassX + cassW - 10, cassTop + cassH - 10],
  ].forEach(([sx, sy]) => {
    ctx.fillStyle = "#6F6878";
    ctx.beginPath();
    ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // Warm cream cassette label
  const lblX = cassX + cassW * 0.08;
  const lblY = cassTop + cassH * 0.12;
  const lblW = cassW * 0.84;
  const lblH = cassH * 0.44;
  ctx.fillStyle = "#FAF6EF";
  ctx.beginPath();
  ctx.roundRect(lblX, lblY, lblW, lblH, 6);
  ctx.fill();

  // Brand purple & lavender accent stripes on label
  ctx.fillStyle = "#5B3E96";
  ctx.fillRect(lblX, lblY + lblH * 0.72, lblW, lblH * 0.18);
  ctx.fillStyle = "#B79CED";
  ctx.fillRect(lblX, lblY + lblH * 0.64, lblW, lblH * 0.06);

  // Transparent tape window connecting both reels
  const winW = cassW * 0.56;
  const winH = cassH * 0.24;
  const winX = (width - winW) * 0.5;
  const winY = cassTop + cassH * 0.62;
  ctx.fillStyle = "#17131B";
  ctx.beginPath();
  ctx.roundRect(winX, winY, winW, winH, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Dynamic occasion label
  ctx.fillStyle = "#302536";
  ctx.font = `600 ${Math.round(width * 0.036)}px "Playfair Display", Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(occasionLabel, width * 0.5, lblY + lblH * 0.38);

  // Rotating reels (start rotating after 2.2s)
  const reelAngle = localTime > 2.1 ? (localTime - 2.1) * 4.5 : 0;
  [cassX + cassW * 0.32, cassX + cassW * 0.68].forEach((rx) => {
    const ry = cassTop + cassH * 0.74;
    const r = Math.min(cassW, cassH) * 0.14;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(reelAngle);
    ctx.fillStyle = "#161319";
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FAF6EF";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#302536";
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
      ctx.stroke();
    }
    ctx.restore();
  });

  ctx.restore();

  // Physical buttons row (PLAY depresses at 1.8s)
  const playPressed = localTime >= 1.8;
  const btnY = deckY + deckH * 0.76;
  const btnW = deckW * 0.16;
  const btnH = deckH * 0.14;
  const labels = ["REW", "PLAY", "FF", "STOP"];
  labels.forEach((lbl, i) => {
    const bx = deckX + deckW * (0.12 + i * 0.2);
    const offset = lbl === "PLAY" && playPressed ? 4 : 0;
    ctx.fillStyle = lbl === "PLAY" && playPressed ? "#5B3E96" : "#4A4552";
    ctx.beginPath();
    ctx.roundRect(bx, btnY + offset, btnW, btnH, 6);
    ctx.fill();
    ctx.fillStyle = "#FAF6EF";
    ctx.font = `600 ${Math.round(width * 0.022)}px "DM Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(lbl, bx + btnW * 0.5, btnY + offset + btnH * 0.5);
  });

  // Amber PLAY indicator LED
  const ledX = deckX + deckW * 0.86;
  const ledY = deckY + deckH * 0.14;
  ctx.fillStyle = playPressed ? "#F4B942" : "#3E3422";
  if (playPressed) {
    ctx.shadowColor = "#F4B942";
    ctx.shadowBlur = 16;
  }
  ctx.beginPath();
  ctx.arc(ledX, ledY, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Animated magnetic tape unspooling from the cassette into the photo strip (1.65s+)
  if (localTime >= 1.65) {
    const tapeP = Math.min(1, (localTime - 1.65) / 1.1);
    const tapeStartX = cassX + cassW * 0.32;
    const tapeStartY = cassTop + cassH * 0.88;
    const tapeTargetY = deckY + deckH + height * 0.14 * tapeP;
    ctx.strokeStyle = "#1E1922";
    ctx.lineWidth = Math.max(6, width * 0.016);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(tapeStartX, tapeStartY);
    ctx.bezierCurveTo(
      tapeStartX - width * 0.08,
      deckY + deckH * 0.92,
      width * 0.25,
      tapeTargetY - height * 0.04,
      width * (0.1 + 0.82 * tapeP),
      tapeTargetY
    );
    ctx.stroke();

    // Subtle brown magnetic sheen along the tape
    ctx.strokeStyle = "rgba(180, 128, 86, 0.45)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.restore();
}

export function drawLuxuryEnvelopeLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localTime: number,
  theme: StationeryTheme = "ivory",
  titleText = "Dearly",
  recipientName = ""
): void {
  const palette: Record<
    StationeryTheme,
    { bg: string; env: string; flap: string; liner: string; ink: string; seal: string }
  > = {
    ivory: { bg: "#F4EFF8", env: "#FAF6EF", flap: "#EFE6D8", liner: "#E4D9F2", ink: "#302536", seal: "#6B46C1" },
    "dusty-rose": { bg: "#F5EFF7", env: "#EDE4F4", flap: "#DFD1EC", liner: "#D4C2E8", ink: "#302536", seal: "#5B3E96" },
    "warm-beige": { bg: "#F2ECE3", env: "#E8DDD0", flap: "#DDD0C0", liner: "#D6C5B2", ink: "#302536", seal: "#7C5CBF" },
    dark: { bg: "#1B1420", env: "#2D2335", flap: "#3A2D44", liner: "#4B3B59", ink: "#FAF6EF", seal: "#9F7AEA" },
  };
  const pal = palette[theme] ?? palette.ivory;

  ctx.save();
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle paper texture grain across stationery backdrop
  ctx.fillStyle = "rgba(91, 62, 150, 0.03)";
  for (let py = 12; py < height; py += 18) {
    for (let px = (py * 7) % 19; px < width; px += 22) {
      ctx.fillRect(px, py, 2, 2);
    }
  }

  const envW = width * 0.84;
  const envH = height * 0.34;
  const envX = (width - envW) * 0.5;
  const envY = height * 0.48;

  // Inner envelope backing & botanical liner visible behind emerging letter
  ctx.fillStyle = pal.liner;
  ctx.beginPath();
  ctx.roundRect(envX, envY, envW, envH, 12);
  ctx.fill();

  // Slide letter card out from INSIDE the envelope pocket (clipped so it's hidden inside initially)
  const letterP = Math.min(1, Math.max(0, (localTime - 1.5) / 1.5));
  const easedLetter = 1 - Math.pow(1 - letterP, 3);
  if (letterP > 0.01) {
    const cardW = envW * 0.88;
    const cardH = envH * 1.15;
    const cardX = (width - cardW) * 0.5;
    // Starts tucked inside envelope (envY + 6), rises gracefully above envelope
    const cardY = envY + 6 - easedLetter * (envH * 0.92);

    ctx.save();
    // Clip above envelope bottom so card never pokes out the bottom
    ctx.beginPath();
    ctx.rect(0, 0, width, envY + envH - 4);
    ctx.clip();

    // Layered secondary stationery sheet slightly rotated behind main letter
    ctx.save();
    ctx.translate(width * 0.5, cardY + cardH * 0.5);
    ctx.rotate(-0.025);
    ctx.fillStyle = "#F5EFFA";
    ctx.beginPath();
    ctx.roundRect(-cardW * 0.49, -cardH * 0.49, cardW * 0.98, cardH * 0.98, 8);
    ctx.fill();
    ctx.restore();

    ctx.shadowColor = "rgba(48, 37, 54, 0.18)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#FFFDF9";
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 8);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Delicate double hairline stationery border & corner flourish
    ctx.strokeStyle = "rgba(107, 70, 193, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cardX + 10, cardY + 10, cardW - 20, cardH - 20);
    ctx.restore();

    // Subtle paper stationery lines, handwriting & decorative flourish
    ctx.save();
    ctx.strokeStyle = "rgba(107, 70, 193, 0.14)";
    ctx.lineWidth = 1;
    for (let ln = 0; ln < 4; ln++) {
      const ly = cardY + cardH * (0.44 + ln * 0.11);
      ctx.beginPath();
      ctx.moveTo(cardX + 26, ly);
      ctx.lineTo(cardX + cardW - 26, ly);
      ctx.stroke();
    }

    ctx.fillStyle = "#302536";
    ctx.font = `italic 600 ${Math.round(width * 0.046)}px "Playfair Display", Georgia, serif`;
    ctx.textAlign = "center";
    ctx.fillText(
      recipientName ? `Dear ${recipientName},` : titleText === "Dearly" ? "With Love," : titleText,
      width * 0.5,
      cardY + cardH * 0.22
    );
    ctx.fillStyle = "#5B3E96";
    ctx.font = `italic 500 ${Math.round(width * 0.03)}px "Playfair Display", Georgia, serif`;
    ctx.fillText(
      recipientName ? titleText : "A note kept in every memory",
      width * 0.5,
      cardY + cardH * 0.36
    );
    ctx.restore();
  }

  // Envelope front pocket (drawn over the bottom half of the sliding letter)
  ctx.save();
  ctx.shadowColor = "rgba(48, 37, 54, 0.22)";
  ctx.shadowBlur = 24;
  ctx.fillStyle = pal.env;
  ctx.beginPath();
  ctx.roundRect(envX, envY, envW, envH, 12);
  ctx.fill();
  ctx.restore();

  // Envelope V-pocket seam lines & fold shadow for realistic paper depth
  ctx.strokeStyle = "rgba(48, 37, 54, 0.14)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(envX + 4, envY + envH - 4);
  ctx.lineTo(width * 0.5, envY + envH * 0.45);
  ctx.lineTo(envX + envW - 4, envY + envH - 4);
  ctx.stroke();

  // Unfolding flap (0.9s - 1.7s)
  const flapP = Math.min(1, Math.max(0, (localTime - 0.9) / 0.8));
  const flapTipY = envY + envH * 0.54 * (1 - flapP * 1.9);
  ctx.fillStyle = pal.flap;
  ctx.beginPath();
  ctx.moveTo(envX, envY);
  ctx.lineTo(envX + envW, envY);
  ctx.lineTo(width * 0.5, flapTipY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(48, 37, 54, 0.1)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3D-shaded Wax seal (breaks 0.45s - 0.95s)
  const sealScale = Math.max(0, 1 - Math.max(0, (localTime - 0.45) / 0.5));
  if (sealScale > 0.02) {
    ctx.save();
    ctx.translate(width * 0.5, envY + envH * 0.48);
    ctx.scale(sealScale, sealScale);
    const sealR = width * 0.058;
    ctx.shadowColor = "rgba(48, 37, 54, 0.28)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = pal.seal;
    ctx.beginPath();
    ctx.arc(0, 0, sealR, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.42)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, sealR * 0.78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = `700 ${Math.round(width * 0.032)}px "Playfair Display", Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("♥", 0, 1);
    ctx.restore();
  }

  ctx.restore();
}

export function drawViewfinderLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localTime: number,
  dateLabel = "2026 · 12 · 14"
): void {
  ctx.save();
  const pad = Math.round(width * 0.06);
  const bLen = Math.round(width * 0.08);
  const pulse = 1 + 0.06 * Math.sin(localTime * 6);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 3;

  // 4 outer viewfinder corners
  const corners = [
    [pad, pad, 1, 1],
    [width - pad, pad, -1, 1],
    [pad, height - pad, 1, -1],
    [width - pad, height - pad, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * bLen, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * bLen);
    ctx.stroke();
  }

  // Center autofocus brackets (pulse amber -> lock green right before capture)
  const afCycle = localTime % 1.4;
  const afLocked = afCycle > 0.75;
  const fw = width * 0.24 * (afLocked ? 0.94 : pulse);
  const fh = height * 0.14 * (afLocked ? 0.94 : pulse);
  const fx = (width - fw) * 0.5;
  const fy = (height - fh) * 0.5;
  ctx.strokeStyle = afLocked ? "#4ADE80" : "#F4B942";
  ctx.lineWidth = 2.5;
  [
    [fx, fy, 1, 1],
    [fx + fw, fy, -1, 1],
    [fx, fy + fh, 1, -1],
    [fx + fw, fy + fh, -1, -1],
  ].forEach(([cx, cy, dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(cx + dx * 18, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * 18);
    ctx.stroke();
  });

  // Rule of thirds subtle grid
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  [1 / 3, 2 / 3].forEach((f) => {
    ctx.beginPath();
    ctx.moveTo(width * f, pad);
    ctx.lineTo(width * f, height - pad);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pad, height * f);
    ctx.lineTo(width - pad, height * f);
    ctx.stroke();
  });

  // Top REC + exposure telemetry
  ctx.fillStyle = Math.floor(localTime * 2) % 2 === 0 ? "#E04F5F" : "rgba(224,79,95,0.4)";
  ctx.beginPath();
  ctx.arc(pad + 14, pad + 26, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `600 ${Math.round(width * 0.026)}px monospace`;
  ctx.textAlign = "left";
  ctx.fillText(afLocked ? "AF-LOCK · f/2.0 · 1/125" : "REC · ISO 400 · 1/125", pad + 28, pad + 31);

  // Retro orange date stamp bottom-right
  ctx.fillStyle = "#F4A242";
  ctx.font = `700 ${Math.round(width * 0.032)}px monospace`;
  ctx.textAlign = "right";
  ctx.fillText(dateLabel, width - pad - 12, height - pad - 18);

  ctx.restore();
}

export function drawNewspaperMastheadLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  headlineText: string,
  dateLabel = "SPECIAL EDITION · 2026"
): void {
  ctx.save();
  const pad = Math.round(width * 0.06);

  // Masthead
  ctx.fillStyle = "#2B2420";
  ctx.font = `700 ${Math.round(width * 0.052)}px "Playfair Display", Georgia, serif`;
  ctx.textAlign = "center";
  ctx.fillText("THE APNE PAL CHRONICLE", width * 0.5, pad + height * 0.035);

  // Double editorial rules
  const ruleY = pad + height * 0.065;
  ctx.strokeStyle = "#2B2420";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(pad, ruleY);
  ctx.lineTo(width - pad, ruleY);
  ctx.stroke();

  ctx.font = `600 ${Math.round(width * 0.024)}px "DM Sans", sans-serif`;
  ctx.fillStyle = "#5B4B63";
  ctx.fillText(dateLabel, width * 0.5, ruleY + height * 0.022);

  // Main Headline
  ctx.fillStyle = "#1E1916";
  ctx.font = `700 ${Math.round(width * 0.056)}px "Playfair Display", Georgia, serif`;
  ctx.fillText(headlineText, width * 0.5, ruleY + height * 0.072, width - pad * 2);

  // Subtle center fold shadow
  const fold = ctx.createLinearGradient(0, height * 0.48, 0, height * 0.52);
  fold.addColorStop(0, "rgba(0,0,0,0)");
  fold.addColorStop(0.5, "rgba(0,0,0,0.08)");
  fold.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = fold;
  ctx.fillRect(0, height * 0.48, width, height * 0.04);

  ctx.restore();
}

export function drawFilmStripSprockets(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localTime: number
): void {
  ctx.save();
  // Continuous 35mm film strip band centered on screen (y: 0.16 .. 0.84)
  const stripTop = Math.round(height * 0.16);
  const stripBot = Math.round(height * 0.84);
  const barH = Math.round(height * 0.068);

  ctx.fillStyle = "#0F0C12";
  ctx.fillRect(0, stripTop, width, barH);
  ctx.fillRect(0, stripBot - barH, width, barH);

  // Subtle celluloid edge highlight & frame edge markings
  ctx.strokeStyle = "rgba(183, 156, 237, 0.25)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, stripTop + 1);
  ctx.lineTo(width, stripTop + 1);
  ctx.moveTo(0, stripBot - 1);
  ctx.lineTo(width, stripBot - 1);
  ctx.stroke();

  const holeW = Math.round(width * 0.044);
  const holeH = Math.round(barH * 0.48);
  const spacing = holeW * 1.85;
  const offset = (localTime * 190) % spacing;

  ctx.fillStyle = "#FAF6EF";
  let idx = 0;
  for (let x = -spacing + offset; x < width + spacing; x += spacing) {
    ctx.beginPath();
    ctx.roundRect(x, stripTop + (barH - holeH) * 0.5, holeW, holeH, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x, stripBot - barH + (barH - holeH) * 0.5, holeW, holeH, 4);
    ctx.fill();
    if (idx % 3 === 0) {
      ctx.fillStyle = "rgba(250, 246, 239, 0.55)";
      ctx.font = `600 ${Math.round(width * 0.018)}px monospace`;
      ctx.fillText(`${String((idx % 24) + 1).padStart(2, "0")}A`, x, stripTop + barH * 0.22);
      ctx.fillStyle = "#FAF6EF";
    }
    idx++;
  }
  ctx.restore();
}

/**
 * Vintage instant camera body at the top of the frame with ejection slot,
 * lens, flash, and rainbow stripe for Polaroid Memories.
 */
export function drawInstantCameraLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  ctx.save();
  const camW = width * 0.72;
  const camH = height * 0.19;
  const camX = (width - camW) * 0.5;
  const camY = height * 0.035;

  // Camera body
  ctx.shadowColor = "rgba(0,0,0,0.28)";
  ctx.shadowBlur = 20;
  ctx.fillStyle = "#FAF6EF";
  ctx.beginPath();
  ctx.roundRect(camX, camY, camW, camH, 16);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = "#DED3C3";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Rainbow accent stripe
  const stripeColors = ["#E05263", "#F4A242", "#59B57A", "#4B86C5"];
  const stripeW = camW * 0.06;
  stripeColors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(camX + camW * 0.5 - (stripeW * 2) + i * stripeW, camY + camH * 0.56, stripeW, camH * 0.24);
  });

  // Lens
  const lensR = Math.min(camW, camH) * 0.26;
  ctx.fillStyle = "#2A242E";
  ctx.beginPath();
  ctx.arc(width * 0.5, camY + camH * 0.44, lensR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#141118";
  ctx.beginPath();
  ctx.arc(width * 0.5, camY + camH * 0.44, lensR * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath();
  ctx.arc(width * 0.5 - lensR * 0.22, camY + camH * 0.44 - lensR * 0.22, lensR * 0.18, 0, Math.PI * 2);
  ctx.fill();

  // Viewfinder & Flash
  ctx.fillStyle = "#302536";
  ctx.beginPath();
  ctx.roundRect(camX + camW * 0.12, camY + camH * 0.2, camW * 0.14, camH * 0.22, 5);
  ctx.fill();
  ctx.fillStyle = "#E8DFD1";
  ctx.beginPath();
  ctx.roundRect(camX + camW * 0.72, camY + camH * 0.18, camW * 0.18, camH * 0.24, 5);
  ctx.fill();

  // Ejection slot at bottom of camera
  ctx.fillStyle = "#19151C";
  ctx.beginPath();
  ctx.roundRect(camX + camW * 0.08, camY + camH * 0.84, camW * 0.84, camH * 0.09, 4);
  ctx.fill();

  ctx.restore();
}

export function drawLightLeakLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localTime: number
): void {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const pulse = 0.72 + 0.28 * Math.sin(localTime * 2.4);

  // Left warm amber/orange film burn
  const gLeft = ctx.createRadialGradient(
    width * 0.04,
    height * (0.42 + 0.08 * Math.sin(localTime * 1.5)),
    width * 0.02,
    width * 0.08,
    height * 0.45,
    width * 0.46
  );
  gLeft.addColorStop(0, `rgba(255, 162, 68, ${(0.42 * pulse).toFixed(3)})`);
  gLeft.addColorStop(0.5, `rgba(255, 108, 42, ${(0.18 * pulse).toFixed(3)})`);
  gLeft.addColorStop(1, "rgba(255, 108, 42, 0)");
  ctx.fillStyle = gLeft;
  ctx.fillRect(0, 0, width, height);

  // Right golden flare
  const gRight = ctx.createRadialGradient(
    width * 0.96,
    height * (0.58 - 0.07 * Math.cos(localTime * 1.7)),
    width * 0.02,
    width * 0.92,
    height * 0.56,
    width * 0.42
  );
  gRight.addColorStop(0, `rgba(255, 198, 105, ${(0.36 * pulse).toFixed(3)})`);
  gRight.addColorStop(0.55, `rgba(236, 120, 56, ${(0.14 * pulse).toFixed(3)})`);
  gRight.addColorStop(1, "rgba(236, 120, 56, 0)");
  ctx.fillStyle = gRight;
  ctx.fillRect(0, 0, width, height);

  ctx.restore();
}

export function drawJournalPageLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  titleText = "A Little Memory Diary"
): void {
  ctx.save();

  // Warm textured cream/ivory diary page
  ctx.fillStyle = "#F5EFE4";
  ctx.fillRect(0, 0, width, height);

  // Subtle ruled journal lines
  ctx.strokeStyle = "rgba(124, 92, 191, 0.12)";
  ctx.lineWidth = 1;
  for (let y = height * 0.18; y < height * 0.92; y += height * 0.042) {
    ctx.beginPath();
    ctx.moveTo(width * 0.11, y);
    ctx.lineTo(width * 0.94, y);
    ctx.stroke();
  }

  // Torn-paper top header strip
  ctx.fillStyle = "#EBE1D0";
  buildTornPaperPath(ctx, width * 0.08, height * 0.04, width * 0.86, height * 0.16, 11, 1);
  ctx.fill();

  // Spiral binding rings along the left edge
  const ringCount = 12;
  for (let i = 0; i < ringCount; i++) {
    const ry = height * (0.08 + i * 0.076);
    ctx.fillStyle = "#4A3F55";
    ctx.beginPath();
    ctx.arc(width * 0.065, ry, width * 0.015, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#8C7D9B";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(width * 0.036, ry, width * 0.028, -0.7, 0.7);
    ctx.stroke();
  }

  // Pressed lavender sprig on upper-left
  ctx.save();
  ctx.translate(width * 0.18, height * 0.12);
  ctx.rotate(-0.35);
  ctx.strokeStyle = "#6F7D5C";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, height * 0.05);
  ctx.lineTo(0, -height * 0.04);
  ctx.stroke();
  for (let b = 0; b < 5; b++) {
    ctx.fillStyle = b % 2 === 0 ? "#8E6FD4" : "#B79CED";
    ctx.beginPath();
    ctx.ellipse((b % 2 === 0 ? -1 : 1) * 5, -height * 0.035 + b * 9, 5, 3, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Handwritten-style journal title
  ctx.fillStyle = "#302536";
  ctx.font = `italic 600 ${Math.round(width * 0.054)}px "Playfair Display", Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(titleText, width * 0.54, height * 0.12, width * 0.68);

  // Bottom airmail postage strip detail
  ctx.strokeStyle = "rgba(91, 62, 150, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(width * 0.68, height * 0.85, width * 0.22, height * 0.075);
  ctx.fillStyle = "rgba(91, 62, 150, 0.55)";
  ctx.font = `600 ${Math.round(width * 0.022)}px "DM Sans", sans-serif`;
  ctx.fillText("MEMORIES · 2026", width * 0.79, height * 0.888);

  ctx.restore();
}

export function drawWashiTapeLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cx: number,
  cy: number,
  w: number,
  h: number,
  rotDeg: number,
  color = "#D8C9ED"
): void {
  ctx.save();
  ctx.translate(cx * width, cy * height);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = color;
  ctx.fillRect(-w * width * 0.5, -h * height * 0.5, w * width, h * height);
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 1;
  ctx.strokeRect(-w * width * 0.5, -h * height * 0.5, w * width, h * height);
  ctx.restore();
}
