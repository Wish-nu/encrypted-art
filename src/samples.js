// Three sample pictures, drawn here so that the page needs no image files.
const scene = (paint) => () => {
  const c = Object.assign(document.createElement('canvas'), { width: 500, height: 500 });
  paint(c.getContext('2d'));
  return c;
};
const fill = (g, colour, path) => { g.fillStyle = colour; g.beginPath(); path(); g.fill(); };
const sky = (g, ...stops) => {
  const s = g.createLinearGradient(0, 0, 0, 500);
  stops.forEach((c, i) => s.addColorStop(i / (stops.length - 1), c));
  g.fillStyle = s; g.fillRect(0, 0, 500, 500);
};

export const samples = [
  { name: 'Hot-air balloon', paint: scene((g) => {
    sky(g, '#0b3a8c', '#1b63b8', '#4b8fd0');
    fill(g, '#dff1ff', () => { g.ellipse(90, 390, 80, 24, 0, 0, 7); g.ellipse(140, 372, 50, 26, 0, 0, 7); });
    fill(g, '#dff1ff', () => { g.ellipse(425, 120, 65, 18, 0, 0, 7); g.ellipse(400, 106, 36, 20, 0, 0, 7); });
    g.save(); g.beginPath(); g.arc(250, 185, 145, Math.PI, 0); g.bezierCurveTo(395, 275, 300, 330, 285, 372); g.lineTo(215, 372); g.bezierCurveTo(200, 330, 105, 275, 105, 185); g.clip();
    ['#e8262b', '#ffd12e', '#ff7a1a', '#ffd12e', '#e8262b'].forEach((c, i) => { g.fillStyle = c; g.fillRect(105 + i * 58, 30, 58, 350); });
    g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(220, 372); g.lineTo(228, 420); g.moveTo(280, 372); g.lineTo(272, 420); g.stroke();
    g.fillStyle = '#c98443'; g.fillRect(218, 418, 64, 48);
  }) },
  { name: 'Sailing boat', paint: scene((g) => {
    sky(g, '#6d1f7a', '#e2465a', '#ffb347');
    fill(g, '#fff0a0', () => g.arc(345, 235, 62, 0, 7));
    g.fillStyle = '#0d4d78'; g.fillRect(0, 325, 500, 175);
    g.fillStyle = '#ffd98a'; for (let i = 0; i < 7; i++) g.fillRect(300 + i * 5, 340 + i * 22, 90 - i * 10, 8);
    fill(g, '#ffffff', () => { g.moveTo(190, 85); g.lineTo(190, 325); g.lineTo(60, 325); });
    fill(g, '#ffd6d6', () => { g.moveTo(205, 125); g.lineTo(205, 325); g.lineTo(290, 325); });
    fill(g, '#8c2f1b', () => { g.moveTo(45, 340); g.lineTo(310, 340); g.lineTo(265, 400); g.lineTo(90, 400); });
  }) },
  { name: 'Fish', paint: scene((g) => {
    sky(g, '#07666f', '#053b52');
    fill(g, '#ff6a1f', () => { g.moveTo(350, 250); g.lineTo(465, 150); g.lineTo(440, 250); g.lineTo(465, 350); });
    fill(g, '#ff8a2b', () => { g.moveTo(170, 165); g.quadraticCurveTo(250, 60, 320, 185); g.lineTo(300, 330); g.quadraticCurveTo(250, 420, 190, 330); });
    fill(g, '#ff8a2b', () => g.ellipse(220, 250, 170, 105, 0, 0, 7));
    g.save(); g.beginPath(); g.ellipse(220, 250, 170, 105, 0, 0, 7); g.clip();
    g.fillStyle = '#fff'; g.fillRect(150, 120, 34, 260); g.fillRect(260, 120, 34, 260); g.restore();
    fill(g, '#fff', () => g.arc(103, 225, 22, 0, 7)); fill(g, '#000', () => g.arc(99, 225, 11, 0, 7));
    g.strokeStyle = '#b8f4ff'; g.lineWidth = 6; [[50, 130, 16], [80, 80, 11], [55, 45, 8]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); });
  }) },
];
