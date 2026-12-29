// Pure-DOM creation helpers using createElement and textContent only.

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === null || val === undefined || val === false) continue;
      if (key === 'className') {
        node.className = String(val);
      } else if (key === 'text') {
        node.textContent = String(val);
      } else if (key === 'dataset' && typeof val === 'object') {
        for (const [dk, dv] of Object.entries(val)) {
          if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
        }
      } else if (key.startsWith('on') && typeof val === 'function') {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (val === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else if (child instanceof Node) {
      node.appendChild(child);
    }
  }
  return node;
}

export function clear(node) {
  node.replaceChildren();
}

export function createBarRow(label, value, max = 100, tone = 'accent') {
  const pct = Math.max(0, Math.min(100, Math.round((value / max) * 100)));
  const fillClass = tone === 'ok' ? 'bar-fill ok' : tone === 'warn' ? 'bar-fill warn' : 'bar-fill';
  const fill = el('div', { className: fillClass });
  fill.style.width = `${pct}%`;
  return el('div', { className: 'bar-row' }, [
    el('span', { className: 'bar-label', text: label }),
    el('div', { className: 'bar-track' }, [fill]),
    el('span', { className: 'bar-num', text: `${pct}%` }),
  ]);
}

export function createKvItem(key, val) {
  return el('div', { className: 'kv-item' }, [
    el('span', { className: 'kv-key', text: key }),
    el('span', { className: 'kv-val', text: val, title: String(val) }),
  ]);
}

function makeSvg(size = 12) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 14 14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.25');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('ui-icon');
  return { ns, svg };
}

function addSvgEl(ns, parent, tag, attrs) {
  const n = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent.appendChild(n);
  return n;
}

export function svgMark() {
  const { ns, svg } = makeSvg(15);
  addSvgEl(ns, svg, 'rect', { x: 1, y: 1, width: 12, height: 12 });
  addSvgEl(ns, svg, 'polygon', { points: '7,3 11,10.5 3,10.5' });
  addSvgEl(ns, svg, 'line', { x1: 7, y1: 1, x2: 7, y2: 3 });
  return svg;
}

export function svgIcon(name) {
  const { ns, svg } = makeSvg(11);
  if (name === 'pause') {
    addSvgEl(ns, svg, 'line', { x1: 4.5, y1: 2.5, x2: 4.5, y2: 11.5 });
    addSvgEl(ns, svg, 'line', { x1: 9.5, y1: 2.5, x2: 9.5, y2: 11.5 });
  } else if (name === 'play') {
    addSvgEl(ns, svg, 'polygon', { points: '3.5,2.5 11.5,7 3.5,11.5' });
  } else if (name === 'chronicle') {
    addSvgEl(ns, svg, 'rect', { x: 2, y: 2, width: 10, height: 10 });
    addSvgEl(ns, svg, 'line', { x1: 4, y1: 5, x2: 10, y2: 5 });
    addSvgEl(ns, svg, 'line', { x1: 4, y1: 7.5, x2: 10, y2: 7.5 });
    addSvgEl(ns, svg, 'line', { x1: 4, y1: 10, x2: 8, y2: 10 });
  } else if (name === 'inspector') {
    addSvgEl(ns, svg, 'circle', { cx: 7, cy: 4.5, r: 2.2 });
    addSvgEl(ns, svg, 'path', { d: 'M2.5 12 C2.5 9.2 4.5 8 7 8 C9.5 8 11.5 9.2 11.5 12' });
  } else if (name === 'save') {
    addSvgEl(ns, svg, 'rect', { x: 2, y: 2, width: 10, height: 10 });
    addSvgEl(ns, svg, 'rect', { x: 4.5, y: 2, width: 5, height: 3.5 });
    addSvgEl(ns, svg, 'line', { x1: 4, y1: 9, x2: 10, y2: 9 });
  } else if (name === 'resource') {
    addSvgEl(ns, svg, 'polygon', { points: '7,1.5 12,4.5 12,9.5 7,12.5 2,9.5 2,4.5' });
    addSvgEl(ns, svg, 'line', { x1: 7, y1: 7, x2: 7, y2: 12.5 });
    addSvgEl(ns, svg, 'line', { x1: 2, y1: 4.5, x2: 7, y2: 7 });
    addSvgEl(ns, svg, 'line', { x1: 12, y1: 4.5, x2: 7, y2: 7 });
  } else if (name === 'weather') {
    addSvgEl(ns, svg, 'circle', { cx: 7, cy: 5.5, r: 2.6 });
    addSvgEl(ns, svg, 'line', { x1: 7, y1: 1, x2: 7, y2: 2 });
    addSvgEl(ns, svg, 'line', { x1: 2, y1: 10.5, x2: 12, y2: 10.5 });
    addSvgEl(ns, svg, 'line', { x1: 3.5, y1: 12.5, x2: 10.5, y2: 12.5 });
  } else if (name === 'monolith') {
    addSvgEl(ns, svg, 'rect', { x: 4.5, y: 1.5, width: 5, height: 10.5 });
    addSvgEl(ns, svg, 'line', { x1: 2, y1: 12.5, x2: 12, y2: 12.5 });
    addSvgEl(ns, svg, 'line', { x1: 4.5, y1: 5, x2: 9.5, y2: 5 });
  } else if (name === 'whisper') {
    addSvgEl(ns, svg, 'rect', { x: 2, y: 2.5, width: 10, height: 7 });
    addSvgEl(ns, svg, 'polyline', { points: '4.5,9.5 4.5,12 7.5,9.5' });
    addSvgEl(ns, svg, 'line', { x1: 4.5, y1: 6, x2: 9.5, y2: 6 });
  } else if (name === 'lens') {
    addSvgEl(ns, svg, 'circle', { cx: 6.2, cy: 6.2, r: 3.8 });
    addSvgEl(ns, svg, 'line', { x1: 9.0, y1: 9.0, x2: 12.2, y2: 12.2 });
  } else if (name === 'lab') {
    addSvgEl(ns, svg, 'polyline', { points: '1.5,10.5 4.5,6.5 7.5,8.5 11.5,3' });
    addSvgEl(ns, svg, 'line', { x1: 1.5, y1: 12, x2: 12.5, y2: 12 });
  } else if (name === 'audioOn') {
    addSvgEl(ns, svg, 'polygon', { points: '2,5 5,5 8.5,2.5 8.5,11.5 5,9 2,9' });
    addSvgEl(ns, svg, 'line', { x1: 10.8, y1: 4.5, x2: 10.8, y2: 9.5 });
    addSvgEl(ns, svg, 'line', { x1: 12.6, y1: 3, x2: 12.6, y2: 11 });
  } else if (name === 'audioOff') {
    addSvgEl(ns, svg, 'polygon', { points: '2,5 5,5 8.5,2.5 8.5,11.5 5,9 2,9' });
    addSvgEl(ns, svg, 'line', { x1: 10.3, y1: 5, x2: 13, y2: 9 });
    addSvgEl(ns, svg, 'line', { x1: 13, y1: 5, x2: 10.3, y2: 9 });
  } else if (name === 'sliders') {
    addSvgEl(ns, svg, 'line', { x1: 1.5, y1: 3.5, x2: 12.5, y2: 3.5 });
    addSvgEl(ns, svg, 'rect', { x: 4, y: 2, width: 2.5, height: 3 });
    addSvgEl(ns, svg, 'line', { x1: 1.5, y1: 7, x2: 12.5, y2: 7 });
    addSvgEl(ns, svg, 'rect', { x: 8.5, y: 5.5, width: 2.5, height: 3 });
    addSvgEl(ns, svg, 'line', { x1: 1.5, y1: 10.5, x2: 12.5, y2: 10.5 });
    addSvgEl(ns, svg, 'rect', { x: 3, y: 9, width: 2.5, height: 3 });
  }
  return svg;
}

export function createSparkline(values, { width = 122, height = 34, tone = 'accent', title = '', maxOverride = null, minOverride = null } = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', title || 'Series');
  svg.classList.add('sparkline-svg');

  const titleEl = document.createElementNS(ns, 'title');
  titleEl.textContent = title || 'Series';
  svg.appendChild(titleEl);

  const safeVals = Array.isArray(values) && values.length > 0 ? values : [0, 0];
  const minVal = minOverride !== null ? minOverride : Math.min(...safeVals);
  const maxVal = maxOverride !== null ? maxOverride : Math.max(...safeVals, minVal + 1);
  const span = Math.max(0.0001, maxVal - minVal);
  const padY = 4;
  const plotH = height - padY * 2;

  // Baseline grid rule
  const baseLine = document.createElementNS(ns, 'line');
  baseLine.setAttribute('x1', '0');
  baseLine.setAttribute('x2', String(width));
  baseLine.setAttribute('y1', String(height - padY));
  baseLine.setAttribute('y2', String(height - padY));
  baseLine.classList.add('sparkline-grid');
  svg.appendChild(baseLine);

  const pts = safeVals.map((v, idx) => {
    const x = safeVals.length > 1 ? (idx / (safeVals.length - 1)) * (width - 4) + 2 : width / 2;
    const norm = Math.max(0, Math.min(1, (v - minVal) / span));
    const y = height - padY - norm * plotH;
    return [x.toFixed(1), y.toFixed(1)];
  });

  const poly = document.createElementNS(ns, 'polyline');
  poly.setAttribute('points', pts.map((p) => p.join(',')).join(' '));
  poly.setAttribute('fill', 'none');
  poly.classList.add('sparkline-line', tone);
  svg.appendChild(poly);

  const last = pts[pts.length - 1];
  const dot = document.createElementNS(ns, 'rect');
  dot.setAttribute('x', String(Number(last[0]) - 2));
  dot.setAttribute('y', String(Number(last[1]) - 2));
  dot.setAttribute('width', '4');
  dot.setAttribute('height', '4');
  dot.classList.add('sparkline-dot', tone);
  svg.appendChild(dot);

  return svg;
}

export function createSegmentedBar(segments) {
  const bar = el('div', { className: 'seg-bar' });
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0) || 1;
  for (const seg of segments) {
    if (seg.value <= 0) continue;
    const part = el('div', {
      className: `seg-part ${seg.tone || 'muted'}`,
      title: `${seg.label}: ${seg.value}`,
    });
    part.style.width = `${((seg.value / total) * 100).toFixed(1)}%`;
    bar.appendChild(part);
  }
  return bar;
}
