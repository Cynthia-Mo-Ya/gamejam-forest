const fs = require('node:fs');
const qrcode = require('./vendor/qrcode-generator.cjs');

const [output] = process.argv.slice(2);
if (!output || !output.toLowerCase().endsWith('.gif')) {
  console.error('用法：node experience-qr.cjs <输出.gif> < schema.txt');
  process.exit(1);
}

try {
  const schema = fs.readFileSync(0, 'utf8').trim();
  const parsed = new URL(schema);
  if (!['sslocal:', 'https:'].includes(parsed.protocol) || !parsed.hostname || /\s/u.test(schema)) {
    console.error('需要平台返回的完整启动 Schema。');
    process.exit(1);
  }
  qrcode.stringToBytes = (value) => [...Buffer.from(value, 'utf8')];
  const qr = qrcode(0, 'M');
  qr.addData(schema);
  qr.make();
  const gifPrefix = 'data:image/gif;base64,';
  const image = qr.createDataURL(6, 24);
  if (!image.startsWith(gifPrefix)) throw new Error('Unexpected image format');
  const bytes = Buffer.from(image.slice(gifPrefix.length), 'base64');
  fs.writeFileSync(output, bytes, { flag: 'wx', mode: 0o600 });
} catch (error) {
  if (error.code === 'ERR_INVALID_URL') console.error('需要平台返回的完整启动 Schema。');
  else if (error.code === 'EEXIST') console.error('输出文件已存在，请换一个路径。');
  else console.error('无法生成或保存体验二维码。');
  process.exitCode = 1;
}
