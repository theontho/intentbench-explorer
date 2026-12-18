import { dlopen } from 'bun:ffi';
import { appendFileSync, closeSync, fsyncSync, ftruncateSync, openSync, readFileSync, writeFileSync } from 'node:fs';

export type Entry = { key: string; finish: string };
export function terminal(row: Entry | undefined): boolean {
  return !!row && ['stop', 'length', 'provider_refusal'].includes(row.finish);
}

// macOS and Linux: the kernel releases the advisory lock even after SIGKILL.
// Lock the journal itself so a second writer cannot race recovery.
export function openJournal(path: string) {
  const lib = dlopen(process.platform === 'darwin' ? '/usr/lib/libSystem.B.dylib' : 'libc.so.6', {
    flock: { args: ['i32', 'i32'], returns: 'i32' },
  });
  const fd = openSync(path, 'a+', 0o600);
  try {
    if (lib.symbols.flock(fd, 2 | 4) !== 0) throw Error('Cannot lock budget journal. Is another evaluation running?');
    const data = readFileSync(fd);
    const end = data.lastIndexOf(10) + 1;
    const latest = new Map<string, Entry>();
    function load(line: string) {
      if (!line.trim()) return;
      const value: unknown = JSON.parse(line);
      if (!value || typeof value !== 'object' || !('key' in value) || typeof value.key !== 'string' ||
          !('finish' in value) || typeof value.finish !== 'string') throw Error('Invalid budget checkpoint');
      const row = { key: value.key, finish: value.finish };
      if (!terminal(latest.get(row.key))) latest.set(row.key, row);
    }
    for (const line of data.subarray(0, end).toString().split('\n')) load(line);
    if (end < data.length) {
      const tail = data.subarray(end);
      try {
        load(tail.toString());
        appendFileSync(fd, '\n');
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        const backup = `${path}.${Date.now()}.partial`;
        writeFileSync(backup, tail, { flag: 'wx', mode: 0o600 });
        ftruncateSync(fd, end);
        console.warn('Saved interrupted final line separately:', backup);
      }
      fsyncSync(fd);
    }
    return {
      latest,
      save(row: Entry) {
        appendFileSync(fd, JSON.stringify(row) + '\n');
        fsyncSync(fd);
        latest.set(row.key, { key: row.key, finish: row.finish });
      },
      close() { closeSync(fd); },
    };
  } catch (error) {
    closeSync(fd);
    throw error;
  } finally { lib.close(); }
}
