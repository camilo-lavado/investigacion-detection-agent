/**
 * PUNTO DE ENTRADA
 *   npm run lab     -> modo laboratorio (panel en /lab, simulador, rangos de demostración)
 *   npm start       -> modo "producción": sin panel, sin fixtures, IP enmascaradas, alertas por consola/archivo/webhook
 */
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const app = createApp(config);

app.server.listen(config.port, () => {
  const base = `http://localhost:${config.port}`;
  console.log(`\nVigía escuchando en ${base}  (modo ${config.labMode ? 'LABORATORIO' : 'normal'})`);
  console.log(`  sitio de ejemplo : ${base}/    llms.txt: ${base}/llms.txt`);
  if (config.labMode) console.log(`  panel interactivo: ${base}/lab`);
  else console.log('  (sin panel: usa LAB_MODE=1 para el laboratorio)');
  if (!app.deps.ipRanges.list().length) console.log('  ⚠ Sin rangos de IP: los bots NO serán verificables. Ejecuta `npm run update-ranges`.');
});
