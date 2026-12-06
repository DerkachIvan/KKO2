export function getCanvasPoint(canvas, e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) * canvas.width) / (rect.width || 1),
    y: ((e.clientY - rect.top) * canvas.height) / (rect.height || 1)
  };
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function hitRect(pt, x, y, w, h) {
  return pt.x >= x && pt.x <= x + w && pt.y >= y && pt.y <= y + h;
}

export function hitCircle(pt, cx, cy, r) {
  return Math.hypot(pt.x - cx, pt.y - cy) <= r;
}

export function drawBenchBackdrop(c, w, h, title = '') {
  c.fillStyle = '#07090b';
  c.fillRect(0, 0, w, h);

  // Subtle industrial mat grid
  c.strokeStyle = 'rgba(255, 183, 77, 0.06)';
  c.lineWidth = 1;
  for (let x = 0; x <= w; x += 24) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, h);
    c.stroke();
  }
  for (let y = 0; y <= h; y += 24) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
  }

  // Workbench border
  c.strokeStyle = '#3c3020';
  c.lineWidth = 1.5;
  c.strokeRect(4, 4, w - 8, h - 8);

  if (title) {
    c.fillStyle = '#8a765d';
    c.font = '11px monospace';
    c.textAlign = 'left';
    c.fillText(title, 14, 20);
  }
}

export function drawGaugeDial(c, cx, cy, r, value01, label, readout, zones = []) {
  c.save();
  // Bezel
  c.fillStyle = '#0d1013';
  c.strokeStyle = '#594329';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fill();
  c.stroke();

  const startA = Math.PI * 0.75;
  const sweepA = Math.PI * 1.5;

  // Background arc
  c.strokeStyle = '#252019';
  c.lineWidth = 7;
  c.beginPath();
  c.arc(cx, cy, r - 9, startA, startA + sweepA);
  c.stroke();

  // Colored zones
  zones.forEach((z) => {
    c.strokeStyle = z.color;
    c.lineWidth = 7;
    c.beginPath();
    c.arc(cx, cy, r - 9, startA + z.from * sweepA, startA + z.to * sweepA);
    c.stroke();
  });

  // Ticks
  c.strokeStyle = '#6f5c44';
  c.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const a = startA + (i / 10) * sweepA;
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16));
    c.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
    c.stroke();
  }

  // Needle
  const clamped = Math.max(0, Math.min(1, value01));
  const na = startA + clamped * sweepA;
  c.strokeStyle = '#ff6b35';
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(cx, cy);
  c.lineTo(cx + Math.cos(na) * (r - 12), cy + Math.sin(na) * (r - 12));
  c.stroke();

  c.fillStyle = '#ffb74d';
  c.beginPath();
  c.arc(cx, cy, 4, 0, Math.PI * 2);
  c.fill();

  c.fillStyle = '#c5a676';
  c.font = '10px monospace';
  c.textAlign = 'center';
  if (readout) c.fillText(readout, cx, cy + r * 0.52);
  if (label) {
    c.fillStyle = '#8a765d';
    c.fillText(label, cx, cy + r + 14);
  }
  c.restore();
}

export function drawKnifeSwitch(c, x, y, w, h, isOn, dragging = false) {
  c.save();
  // Base housing
  c.fillStyle = '#121519';
  c.strokeStyle = isOn ? '#ff6b35' : '#4ade80';
  c.lineWidth = 2;
  c.fillRect(x, y, w, h);
  c.strokeRect(x, y, w, h);

  // Top & bottom contacts
  c.fillStyle = '#b48a4e';
  c.fillRect(x + w * 0.25, y + 14, w * 0.5, 10);
  c.fillRect(x + w * 0.25, y + h - 24, w * 0.5, 10);

  // Status lamp
  c.fillStyle = isOn ? '#ff4d4d' : '#4ade80';
  c.shadowColor = c.fillStyle;
  c.shadowBlur = 10;
  c.beginPath();
  c.arc(x + w / 2, y - 14, 6, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;

  // Blade + handle
  const leverY = isOn ? y + 22 : y + h - 28;
  c.strokeStyle = '#9aa5b1';
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(x + w * 0.3, y + h / 2);
  c.lineTo(x + w * 0.72, leverY);
  c.stroke();

  c.fillStyle = dragging ? '#ffb74d' : isOn ? '#c94a38' : '#2f855a';
  c.strokeStyle = '#e8c996';
  c.lineWidth = 1.5;
  c.fillRect(x + w * 0.52, leverY - 9, w * 0.42, 18);
  c.strokeRect(x + w * 0.52, leverY - 9, w * 0.42, 18);

  c.fillStyle = isOn ? '#ff8b73' : '#4ade80';
  c.font = 'bold 10px monospace';
  c.textAlign = 'center';
  c.fillText(isOn ? '220В ВКЛ' : 'ОБЕСТОЧЕНО', x + w / 2, y + h + 15);
  c.restore();
}

export function drawToolIcon(c, toolId, cx, cy, scale = 1, angle = 0) {
  c.save();
  c.translate(cx, cy);
  c.rotate(angle);
  c.scale(scale, scale);

  if (toolId === 'wrench') {
    c.strokeStyle = '#d1d5db';
    c.fillStyle = '#6b7280';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(-24, -4, 42, 8, 3);
    c.fill();
    c.stroke();
    // Open jaw
    c.beginPath();
    c.arc(20, 0, 10, 0.55, Math.PI * 2 - 0.55);
    c.lineTo(14, -4);
    c.lineTo(14, 4);
    c.closePath();
    c.fill();
    c.stroke();
  } else if (toolId === 'breaker_key') {
    c.strokeStyle = '#fbbf24';
    c.fillStyle = '#92400e';
    c.lineWidth = 2;
    // Insulated T handle
    c.beginPath();
    c.roundRect(-22, -12, 14, 24, 3);
    c.fill();
    c.stroke();
    // Metal shaft + bit
    c.strokeStyle = '#e5e7eb';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(-8, 0);
    c.lineTo(22, 0);
    c.stroke();
    c.fillStyle = '#e5e7eb';
    c.fillRect(18, -7, 8, 14);
  } else if (toolId === 'soldering_iron') {
    // Handle
    c.fillStyle = '#b45309';
    c.strokeStyle = '#fbbf24';
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(-26, -5, 22, 10, 3);
    c.fill();
    c.stroke();
    // Barrel
    c.fillStyle = '#9ca3af';
    c.fillRect(-4, -3, 18, 6);
    // Hot tip
    c.fillStyle = '#ff6b35';
    c.beginPath();
    c.moveTo(14, -3);
    c.lineTo(28, 0);
    c.lineTo(14, 3);
    c.closePath();
    c.fill();
  } else if (toolId === 'multimeter') {
    c.fillStyle = '#b45309';
    c.strokeStyle = '#ffb74d';
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(-14, -18, 28, 36, 3);
    c.fill();
    c.stroke();
    c.fillStyle = '#0c1512';
    c.fillRect(-10, -14, 20, 12);
    c.fillStyle = '#4ade80';
    c.font = '8px monospace';
    c.textAlign = 'center';
    c.fillText('Ω/V', 0, -5);
    c.strokeStyle = '#e5e7eb';
    c.beginPath();
    c.arc(0, 8, 6, 0, Math.PI * 2);
    c.stroke();
  } else {
    // flashlight
    c.fillStyle = '#374151';
    c.strokeStyle = '#9ca3af';
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(-22, -6, 30, 12, 3);
    c.fill();
    c.stroke();
    c.fillStyle = '#fde68a';
    c.fillRect(8, -8, 10, 16);
  }
  c.restore();
}

export function spawnParticles(particles, x, y, color = '#ffb74d', count = 12, speed = 2.5) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (0.3 + Math.random() * 0.8) * speed;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 1,
      decay: 0.03 + Math.random() * 0.03,
      size: 2 + Math.random() * 2.5,
      color
    });
  }
}

export function updateAndDrawParticles(c, particles) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    c.save();
    c.globalAlpha = Math.max(0, p.life);
    c.fillStyle = p.color;
    c.beginPath();
    c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}
