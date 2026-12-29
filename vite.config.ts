import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { readFileSync } from 'node:fs';

// Keep the canonical JSON intact for validators and Node simulations. The browser
// needs ids, seats, scopes and rules up front, but only one country's detailed map.
function districtChunks(): Plugin {
  const file = path.resolve(__dirname, 'src/data/districts.json');
  const prefix = 'virtual:districts/';
  let source = JSON.parse(readFileSync(file, 'utf8'));
  return {
    name: 'district-chunks',
    resolveId(id) {
      if (id.startsWith(prefix)) return '\0' + id;
    },
    handleHotUpdate({ file: changed, server }) {
      if (changed !== file) return;
      source = JSON.parse(readFileSync(file, 'utf8'));
      server.moduleGraph.invalidateAll();
      server.ws.send({ type: 'full-reload' });
      return [];
    },
    load(id) {
      if (!id.startsWith('\0' + prefix)) return;
      this.addWatchFile(file);
      const key = id.slice(prefix.length + 1);
      if (key !== 'index') return 'export default ' + JSON.stringify(source.countries[key]);
      const index = JSON.stringify(source, (key, value) =>
        key === 'path' || key === 'blocs' ? undefined : value);
      const loaders = Object.keys(source.countries).map(country =>
        JSON.stringify(country) + ': () => import(' + JSON.stringify(prefix + country) + ')');
      return `const data = ${index};
        const loaders = {${loaders.join(',')}};
        data.loadCountry = async country => {
          if (!Object.hasOwn(loaders, country)) return;
          const module = await loaders[country]();
          data.countries[country] = module.default;
          delete loaders[country];
        };
        export default data;`;
    },
  };
}

export default defineConfig({
  plugins: [react(), districtChunks()],
  resolve: {
    alias: {
      '@/data/districts.json': 'virtual:districts/index',
      '@': path.resolve(__dirname, 'src'),
    },
  },
});
