// The standalone lab can run on a laptop without WebGL or a remote model.
const mode = new URLSearchParams(location.search).get('lab');
if (mode === 'energy' || mode === 'policy') {
  const { start } = await import('./research/standalone.js');
  start(mode);
} else {
  await import('./main.js');
}
