import { randomFillSync } from 'node:crypto';
import { Buffer } from 'node:buffer';

const text = (value: string) => {
  const bytes = Buffer.from(value, 'latin1');
  const length = Buffer.alloc(4);
  length.writeInt32LE(bytes.length);
  return Buffer.concat([length, bytes]);
};
const int = (key: string, value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeInt32LE(value);
  return Buffer.concat([text(key), bytes]);
};
const double = (key: string, value: number) => {
  const bytes = Buffer.alloc(8);
  bytes.writeDoubleLE(value);
  return Buffer.concat([text(key), bytes]);
};

/** A small valid SIGPROC file of 8-bit noise. The content differs on every call. */
export function filterbankFile(sourceName: string): Buffer {
  const [samples, channels] = [16, 64];
  return Buffer.concat([
    text('HEADER_START'),
    text('source_name'),
    text(sourceName),
    int('telescope_id', 6),
    int('data_type', 1),
    double('fch1', 1420),
    double('foff', -0.001),
    int('nchans', channels),
    int('nbits', 8),
    int('nifs', 1),
    double('tstart', 59000),
    double('tsamp', 1),
    text('HEADER_END'),
    randomFillSync(Buffer.alloc(samples * channels)),
  ]);
}
