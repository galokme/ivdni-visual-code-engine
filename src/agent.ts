export { inspect } from './inspect.js';

async function loadMcp() {
  const name = '@ivdni/mcp';
  return import(name).catch((error) => {
    if (error.code === 'ERR_MODULE_NOT_FOUND') throw Error('Install @ivdni/mcp to use the MCP adapter.');
    throw error;
  });
}

export async function serveStdio(url: string, write = false) {
  return (await loadMcp()).serveStdio(url, write);
}
