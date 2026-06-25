// Instance pdfmake prête à l'emploi, polices branchées UNE fois.
//
// On importe en STATIQUE (pas de dynamic import) : l'interop CJS→ESM de Vite est
// alors stable et déterministe. Le dynamic import + `.default` cassait par
// intermittence (« Roboto-Medium.ttf not found ») au gré du cache d'optim de Vite.
// vfs_fonts (pdfmake 0.3.x) fait `module.exports = <map des polices>` → l'import
// par défaut EST cette map. Ce module reste chargé à la demande car il n'est lui-
// même importé que dynamiquement (depuis l'appel à facture).
import pdfMake from 'pdfmake/build/pdfmake';
import vfsFonts from 'pdfmake/build/vfs_fonts';

pdfMake.vfs = vfsFonts;

export default pdfMake;
