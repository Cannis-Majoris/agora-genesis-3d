export const version = 'agora-research/1';
export const sum = xs => xs.reduce((a,b) => a+b, 0);
export const mean = xs => sum(xs) / xs.length;

// Linear interpolation between adjacent order statistics (type 7).
export function quantile(xs, p) {
  const values = [...xs].sort((a,b) => a-b);
  const x = (xs.length-1) * p;
  return values[Math.floor(x)] + (x % 1) * (values[Math.ceil(x)] - values[Math.floor(x)]);
}

export function paired(pairs) {
  const differences = pairs.map(([a,b]) => b-a);
  return {
    a:mean(pairs.map(r => r[0])), b:mean(pairs.map(r => r[1])),
    delta:mean(differences), low:quantile(differences,0.1), high:quantile(differences,0.9),
    above:differences.filter(d => d > 0).length,
    below:differences.filter(d => d < 0).length,
    equal:differences.filter(d => d === 0).length,
  };
}

export function bounded(x, min, max) {
  if (!Number.isFinite(x) || x < min || x > max) throw Error('range');
  return x;
}

// Export only schema-controlled field names, ISO dates and numeric values.
export function csv(rows) {
  const keys = Object.keys(rows[0]);
  return [keys.join(','), ...rows.map(row => keys.map(k => row[k]).join(','))].join('\n') + '\n';
}
