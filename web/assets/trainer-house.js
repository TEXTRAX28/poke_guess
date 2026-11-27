// Native field pixels. The courtyard, facade and roof use the field's existing swatches.
export function houseAnchor(width) {
  return Math.round(width * (width < 180 ? 0.7 : 0.53));
}

export function trainerHouse(c, width, height, horizon, palette) {
  const x = houseAnchor(width),
    y = horizon + 4;
  const {
    ink,
    paper,
    cream,
    reed,
    brick,
    coral,
    gold,
    mist,
    moss,
    pine,
    forest,
    deep,
    hill,
  } = palette;
  const box = (dx, dy, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x + dx, y + dy, w, h);
  };
  // The lane turns left in front of the door and widens toward the viewer.
  for (let i = 0; i < height - y; i++) {
    const bend = Math.round(x - width * (width < 180 ? 0.29 : 0.4)),
      turn = width < 180 ? 11 : 20;
    const progress = Math.min(1, i / turn);
    const centre = -Math.round(
      bend * progress * progress * (3 - 2 * progress) +
        Math.max(0, i - turn) * 0.1,
    );
    const half = 5 + Math.floor(i * 0.3);
    box(centre - half - 1, i, half * 2 + 2, 1, forest);
    box(centre - half, i, half * 2, 1, reed);
    if (i % 4 === 1)
      for (let j = -half + 1 + (i % 7); j < half - 2; j += 7)
        box(centre + j, i, 3, 1, hill);
  }
  // A rope sags between the posts. Leave the middle open onto the lane.
  for (const start of [-36, 17]) {
    for (let i = 0; i < 17; i++)
      box(start + i, 1 + (i % 8 > 1 && i % 8 < 7 ? 1 : 0), 1, 1, reed);
    for (const dx of [0, 8, 16]) {
      box(start + dx, -1, 2, 7, ink);
      box(start + dx, -2, 2, 2, reed);
    }
  }
  for (const side of [-1, 1]) {
    const a = side < 0 ? -30 : 16;
    box(a, -3, 14, 6, deep);
    box(a + 1, -5, 12, 5, pine);
    box(a + 3, -6, 7, 2, moss);
    for (const d of [2, 6, 10]) box(a + d, -4, 2, 1, hill);
  }
  // Main block, shaded side wall and stone plinth.
  box(-21, -20, 42, 21, ink);
  box(-20, -19, 39, 18, paper);
  box(15, -19, 5, 18, reed);
  box(-20, -3, 40, 3, hill);
  box(-21, 0, 42, 2, forest);
  for (const dx of [-16, 10]) {
    box(dx, -15, 7, 8, forest);
    box(dx + 1, -14, 5, 6, mist);
    box(dx + 3, -14, 1, 6, forest);
    box(dx + 1, -12, 5, 1, forest);
    box(dx - 1, -7, 9, 2, reed);
  }
  // A broad tiled roof with a separate, steep central gable.
  for (let i = 0; i < 10; i++) {
    const e = Math.min(i, 6);
    box(-18 - e, -29 + i, 36 + e * 2, 1, ink);
    box(-17 - e, -29 + i, 34 + e * 2, 1, i % 3 === 0 ? coral : brick);
    if (i % 3 === 1)
      for (let dx = -15 - e + (i % 2) * 3; dx < 15 + e; dx += 7)
        box(dx, -29 + i, 1, 1, coral);
  }
  box(-24, -19, 48, 2, ink);
  box(-21, -17, 42, 1, reed);
  box(12, -31, 4, 7, brick);
  box(11, -32, 6, 2, ink);
  for (let i = 0; i < 14; i++) {
    box(-i, -34 + i, 2 * i + 1, 1, ink);
    if (i > 1) box(1 - i, -34 + i, 2 * i - 1, 1, i % 4 === 0 ? reed : paper);
  }
  box(-13, -20, 27, 1, ink);
  // A bordered field emblem over an arched pair of doors.
  const emblem = [
    "...OOOO...",
    "..ORRRRO..",
    ".ORRRRRRO.",
    ".OOOOOOOO.",
    ".OOWWWOOO.",
    ".OWWOOOWO.",
    "..OWWWWO..",
    "...OOOO...",
  ];
  const colors = { O: ink, R: coral, W: cream };
  emblem.forEach((row, i) =>
    [...row].forEach((v, j) => {
      if (colors[v]) box(j - 5, -30 + i, 1, 1, colors[v]);
    }),
  );
  box(-3, -17, 7, 2, forest);
  box(-5, -15, 11, 14, ink);
  box(-4, -14, 9, 13, brick);
  box(-3, -16, 7, 2, brick);
  box(0, -14, 1, 13, ink);
  box(-3, -13, 2, 6, mist);
  box(2, -13, 2, 6, mist);
  box(-2, -6, 1, 1, gold);
  box(2, -6, 1, 1, gold);
  box(-6, -1, 13, 2, reed);
  box(-7, 1, 15, 1, paper);
  for (const a of [-9, 8]) {
    box(a, -14, 2, 2, ink);
    box(a - 1, -12, 4, 5, ink);
    box(a, -11, 2, 3, gold);
  }
  for (const a of [-13, 11]) {
    box(a, -4, 4, 4, brick);
    box(a - 1, -5, 6, 2, coral);
    box(a + 1, -8, 1, 3, pine);
  }
  // Double-suspended path sign with a white trail mark.
  box(26, -13, 2, 15, ink);
  box(20, -13, 8, 2, forest);
  box(20, -11, 1, 3, ink);
  box(24, -11, 1, 3, ink);
  box(18, -8, 9, 5, ink);
  box(19, -7, 7, 3, reed);
  box(21, -6, 3, 1, paper);
}

export function houseIdle(c, width, horizon, tick, p) {
  const x = houseAnchor(width),
    y = horizon + 4,
    frame = Math.floor(tick / 5) % 4;
  c.fillStyle = frame === 1 || frame === 3 ? p.cream : p.gold;
  for (const a of [-9, 8]) c.fillRect(x + a, y - 11, 2, 2);
  for (const a of [-13, 11]) {
    const lean = frame === 1 ? 1 : frame === 3 ? -1 : 0;
    c.fillStyle = p.moss;
    c.fillRect(x + a, y - 7, 3, 1);
    c.fillStyle = p.coral;
    c.fillRect(x + a + lean, y - 9, 3, 2);
    c.fillStyle = p.gold;
    c.fillRect(x + a + 1 + lean, y - 9, 1, 1);
  }
}
