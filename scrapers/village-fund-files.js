// Gets the files of the Dana Desa. An answer that is not what we asked for stops the run, and is not kept.
import './browser.js';
import { existsSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';

async function get(url, timeout) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });

  if (!response.ok) {
    throw new Error(`${response.status} for ${url}`);
  }

  return response;
}

export async function download(url, file) {
  if (existsSync(file)) {
    return;
  }

  const body = Buffer.from(await (await get(url, 300_000)).arrayBuffer());

  // A page about an error can come with status 200, and would stay here for all later runs.
  if (!body.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw new Error(`Not a PDF: ${url}`);
  }

  // A run that stops here must not leave half a file.
  await writeFile(`${file}.tmp`, body);
  await rename(`${file}.tmp`, file);
}

// The files that the page of an index links to. Only these are read, so an old file in `raw/` does no harm.
export async function filesOfIndex(url, pattern, count) {
  const files = [...new Set((await (await get(url, 60_000)).text()).match(pattern))].sort();

  if (files.length !== count) {
    throw new Error(`${files.length} files on ${url}, not ${count}`);
  }

  return files;
}
