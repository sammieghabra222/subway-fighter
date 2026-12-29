// version.txt says which build a site is serving: the name of its script, and when it was built
const version = {
  name: 'version',
  generateBundle(_, files) {
    const js = Object.keys(files).find((f) => f.endsWith('.js'));
    this.emitFile({ type: 'asset', fileName: 'version.txt', source: `Subway Fighter\n${js}\nbuilt ${new Date().toISOString()}\n` });
  },
};
export default { base: './', build: { chunkSizeWarningLimit: 2000 }, plugins: [version] };
