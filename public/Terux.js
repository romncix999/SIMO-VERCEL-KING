/* T-Rex for KING TASK: drawn on the dragon's canvas, called from dragon.js */
window.drawTerux = (x, X, Y, face, t, run, jaw, prey) => {
  const ph = run ? t * 13 : 1.2, bob = run ? -Math.abs(Math.sin(ph)) * 4 : 0;
  const place = () => { x.save(); x.translate(X, Y + bob); x.scale(face, 1); x.lineCap = x.lineJoin = "round"; };
  const fill = (color, d) => { x.fillStyle = color; x.fill(new Path2D(d)); };
  const line = (color, width, pts) => {
    x.strokeStyle = color; x.lineWidth = width; x.beginPath();
    pts.forEach((p) => x.lineTo(p[0], p[1])); x.stroke();
  };
  const leg = (hx, p, color) => {
    const fx = hx + (run ? Math.sin(p) * 18 : 4), fy = 40 - (run ? Math.max(0, Math.cos(p)) * 14 : 0);
    const knee = [(hx + fx) / 2 + 12, fy / 2];
    line(color, 14, [[hx, 0], knee]); line(color, 8, [knee, [fx, fy]]);
    line(color, 5, [[fx, fy], [fx + 13, fy + 1]]);
    line("#f4ead0", 2, [[fx + 13, fy + 1], [fx + 17, fy + 3]]);
  };
  const teeth = (y, h) => {
    x.fillStyle = "#fffbe8";
    for (let i = 10; i < 38; i += 6) { x.beginPath(); x.moveTo(i, y); x.lineTo(i + 2.5, y + h); x.lineTo(i + 5, y); x.fill(); }
  };

  place();
  leg(-6, ph + Math.PI, "#1f4a22");
  const g = x.createLinearGradient(0, -34, 0, 16);
  g.addColorStop(0, "#5fae45"); g.addColorStop(1, "#24551f");
  fill(g, "M-92 -16Q-50 -8 -24 -24Q4 -40 22 -28Q28 -40 34 -46L50 -28Q36 -14 30 -2Q14 18 -10 13Q-32 6 -92 -16Z");
  fill("#c9b56a", "M-30 4Q0 14 26 -6Q18 15 -6 13Q-22 11 -30 4Z");
  for (let i = -5; i <= 1; i++) { const bx = i * 11 + 8, by = -25 - (i + 5) * 1.6 + (i < -2 ? 7 : 0); fill("#1c3d18", `M${bx} ${by}l4 -8l5 7Z`); }
  x.save(); x.translate(36, -30); x.rotate(jaw * .5);
  fill("#3d7a30", "M-4 -2L34 3Q37 9 30 11Q14 16 -2 8Z"); teeth(3, -5);
  x.restore();
  x.restore();

  // the prey sits between the two jaws
  if (prey) prey(X + 62 * face, Y + bob - 28);

  place();
  x.save(); x.translate(36, -34); x.rotate(-jaw * .25);
  fill("#55a03f", "M-8 -4Q-4 -30 18 -26L40 -19Q50 -12 45 -3L8 0Q-6 2 -8 -4Z"); teeth(-2, 7);
  fill("#ffd21f", "M8 -18a5 4 0 1 0 10 0a5 4 0 1 0 -10 0Z"); fill("#200", "M12 -21h2v6h-2Z");
  line("#1c3d18", 3, [[6, -24], [20, -21]]);
  x.restore();
  const hand = prey ? [54, -18] : [44, -2];
  line("#2f6a27", 7, [[22, -10], [34, 3], hand]);
  line("#f4ead0", 2, [hand, [hand[0] + 6, hand[1] - 3]]); line("#f4ead0", 2, [hand, [hand[0] + 6, hand[1] + 3]]);
  leg(-14, ph, "#3d7a30");
  x.restore();
};
