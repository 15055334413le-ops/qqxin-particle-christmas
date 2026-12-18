import { readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const modelPaths = {
  santa: './santa-claus-character.glb',
  reindeer: './christmas-reindeer.glb',
  sleigh: './royal-sleigh.glb',
  giftBase: './luxury-gift-base.glb',
  giftLid: './luxury-gift-lid.glb',
  pine: './snowy-pine.glb',
  fir: './tall-fir.glb',
  boulder: './snow-boulder.glb',
  chalet: './winter-chalet.glb',
  pier: './winter-pier.glb',
  lamp: './winter-lamp.glb',
  qqxin: './qqxin-chibi.glb',
  snowman: './winter-snowman.glb',
  musicBox: './music-box-base.glb',
};
const models = Object.fromEntries(await Promise.all(
  Object.entries(modelPaths).map(async ([name, path]) => {
    const bytes = await readFile(new URL(path, import.meta.url));
    if (bytes.toString('ascii', 0, 4) !== 'glTF') {
      throw new Error('Invalid GLB asset: ' + path);
    }
    return [name, bytes.toString('base64')];
  }),
));
await writeFile(new URL('./models.js', import.meta.url), 'window.christmasModels=' + JSON.stringify(models) + ';\n');
await build({ entryPoints: ['scene.source.js'], bundle: true, minify: true, outfile: 'scene.js' });
