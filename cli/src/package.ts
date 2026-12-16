import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { verifyRpk } from './rpk/repack';
import { readZip } from './rpk/zip';

export async function inspect(path: string) {
  if (!/\.rpk$/i.test(path)) throw Error('Chỉ nhận gói .rpk');
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > 8 * 1024 ** 2) throw Error('Cần file RPK tối đa 8 MiB.');
  const bytes = Uint8Array.from(readFileSync(path));
  const checked = await verifyRpk(bytes);
  if (!checked.ok) throw Error('RPK không hợp lệ: '+checked.errors.join(', '));
  const {entries} = readZip(bytes);
  const files = new Map(entries.map(e => [e.name,e.data]));
  if (entries.length !== files.size) throw Error('Trùng tên file trong RPK');
  const m = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
  const id = String(m.package);
  if (!/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/.test(id) || !m.deviceTypeList?.includes('watch') ||
      !Number.isSafeInteger(m.versionCode) || m.versionCode < 1 || m.versionCode > 0x7fffffff)
    throw Error('Manifest hoặc loại thiết bị không phù hợp.');
  const entry = m.router?.entry;
  if (!files.get('app.jsc')?.length || !files.get(entry+'/'+m.router?.pages?.[entry]?.component+'.jsc')?.length)
    throw Error('Thiếu bytecode .jsc. Hãy build lại với --enable-jsc.');
  return {id, versionCode: Number(m.versionCode), version: String(m.versionName), bytes,
    sha256:createHash('sha256').update(bytes).digest('hex'), cert:checked.certificateSha256,
    expanded: entries.reduce((n,e) => n+e.data.length,0)};
}
export type Package = Awaited<ReturnType<typeof inspect>>;
