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

export function svgMark() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 14 14');
  svg.setAttribute('aria-hidden', 'true');
  const outer = document.createElementNS(ns, 'rect');
  outer.setAttribute('x', '1');
  outer.setAttribute('y', '1');
  outer.setAttribute('width', '12');
  outer.setAttribute('height', '12');
  outer.setAttribute('fill', 'none');
  outer.setAttribute('stroke', 'currentColor');
  outer.setAttribute('stroke-width', '1.2');
  const tri = document.createElementNS(ns, 'polygon');
  tri.setAttribute('points', '7,3 11,10.5 3,10.5');
  tri.setAttribute('fill', 'none');
  tri.setAttribute('stroke', 'currentColor');
  tri.setAttribute('stroke-width', '1.2');
  svg.appendChild(outer);
  svg.appendChild(tri);
  return svg;
}
