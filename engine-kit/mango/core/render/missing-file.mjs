// What to say when a file the page must have (a script, an import, the page itself) is not found: which file asked
// for it, and where its path counts from, so whoever wrote the page can fix the right line.
export function missingFile({ path, type, status, from }) {
  const said = `the page needs ${path} (a ${type}) but the server answered ${status}.`;
  let by = null;
  try { by = from ? new URL(from).pathname : null; } catch {}
  if (by && by !== path && /\.m?js$/.test(by)) {
    const dir = by.slice(0, by.lastIndexOf('/') + 1);
    return `${said} ${by} asked for it: an import's path counts from the folder of the file that holds it (${dir}), ` +
      `so check that import in ${by} ("./" is that folder, "../" the one above it).`;
  }
  return `${said} Check the path: an absolute URL counts from the library root (like /core/lib.js, see core/README.md), ` +
    `a relative one from the page's own folder.`;
}
