// pdfmake/build/* n'expose pas de types → on les déclare a minima.
declare module 'pdfmake/build/pdfmake' {
  const pdfMake: {
    vfs: unknown;
    createPdf: (def: unknown) => { download: (name?: string) => void; open: () => void };
  };
  export default pdfMake;
}
declare module 'pdfmake/build/vfs_fonts' {
  const vfs: Record<string, string>;
  export default vfs;
}
