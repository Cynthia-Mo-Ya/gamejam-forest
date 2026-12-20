import {execFileSync} from 'node:child_process';
import {randomBytes, X509Certificate} from 'node:crypto';
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {isIPv4} from 'node:net';
import {homedir, networkInterfaces} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const defaultDir = path.join(homedir(), '.doudou-valley');
const privateIP = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.)/;

export function getLanAddresses() {
  return Object.values(networkInterfaces()).flat()
    .filter(info => info?.family === 'IPv4' && !info.internal)
    .map(info => info.address)
    .sort((a,b) => Number(privateIP.test(b)) - Number(privateIP.test(a)));
}

function openssl(cwd, ...args) {
  try {
    execFileSync('openssl', args, {cwd, stdio: ['ignore', 'pipe', 'pipe']});
  } catch (error) {
    if (error.code === 'ENOENT') throw Error('生成局域网证书需要 OpenSSL。请安装 openssl 或同时指定 LAN_TLS_CERT 和 LAN_TLS_KEY。');
    throw error;
  }
}

// Only the local CA persists. Each launch signs a short-lived leaf for the
// current network, so DHCP changes never require reinstalling the same CA.
export function localCertificate(ips, dir = defaultDir) {
  const authority = path.join(dir, 'lan-ca');
  const publicFile = path.join('share', 'Doudou-LAN.cer');
  const caFile = path.join(authority, publicFile);
  const caKey = path.join(authority, 'ca.key');
  mkdirSync(dir, {recursive:true, mode:0o700});
  const temp = mkdtempSync(path.join(dir, '.issue-'));
  try {
    const names = ['DNS:localhost','IP:127.0.0.1','IP:::1'];
    for (const ip of ips) if (isIPv4(ip) && privateIP.test(ip)) names.push('IP:' + ip);
    const config = path.join(temp, 'openssl.cnf');
    writeFileSync(config, `[req]
distinguished_name = dn
[dn]
[ca_cert]
basicConstraints = critical,CA:TRUE,pathlen:0
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
[server_cert]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = ${names.join(',')}
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
`);
    const request = ['req','-config',config,'-newkey','rsa:2048','-nodes','-sha256'];
    if (!existsSync(authority)) {
      // Publish the pair together. Never replace a CA already trusted by players.
      const next = path.join(temp, 'new-ca');
      mkdirSync(path.join(next, 'share'), {recursive:true, mode:0o700});
      openssl(next, ...request, '-x509','-extensions','ca_cert','-days','1095',
        '-subj','/CN=Doudou Valley LAN CA ' + randomBytes(4).toString('hex'),
        '-keyout','ca.key','-outform','DER','-out',publicFile);
      chmodSync(path.join(next, 'ca.key'), 0o600);
      renameSync(next, authority);
    }
    const ca = new X509Certificate(readFileSync(caFile));
    if (!ca.ca || ca.validToDate <= new Date()) throw Error('局域网根证书无效或已过期，请更新根证书并重新分发。');
    writeFileSync(path.join(temp, 'ca.pem'), ca.toString());
    openssl(temp, ...request, '-new','-subj','/CN=Doudou Valley LAN','-keyout','server.key','-out','server.csr');
    openssl(temp, 'x509','-req','-in','server.csr','-CA','ca.pem','-CAkey',caKey,
      '-set_serial','0x'+randomBytes(16).toString('hex'),'-sha256','-days','90',
      '-extfile',config,'-extensions','server_cert','-out','server.pem');
    return {
      key:readFileSync(path.join(temp, 'server.key')), cert:readFileSync(path.join(temp, 'server.pem')),
      caFile, fingerprint:ca.fingerprint256,
    };
  } finally {
    rmSync(temp, {recursive:true, force:true});
  }
}

export function serverOptions(args = process.argv.slice(2), env = process.env) {
  const port = Number(args.find(arg => !arg.startsWith('--')) ?? env.PORT ?? 8173);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('请指定有效的 HTTP 端口。');
  const {LAN_TLS_CERT:certFile, LAN_TLS_KEY:keyFile} = env;
  if (!args.includes('--https') && !certFile && !keyFile) return {port};
  const httpsPort = Number(env.HTTPS_PORT ?? 8443);
  if (!Number.isInteger(httpsPort) || httpsPort < 0 || httpsPort > 65535 || (httpsPort && httpsPort === port)) {
    throw Error('HTTPS_PORT 必须是与 HTTP 端口不同的有效端口。');
  }
  if (!certFile && !keyFile) return {port, httpsPort, tls:localCertificate(getLanAddresses())};
  if (!certFile || !keyFile) throw Error('请同时指定 LAN_TLS_CERT 和 LAN_TLS_KEY。');
  const keyPath = realpathSync(keyFile);
  const relative = path.relative(realpathSync(project), keyPath);
  if (!relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) {
    throw Error('请将 LAN_TLS_KEY 私钥放在项目目录之外。');
  }
  return {port, httpsPort, tls:{cert:readFileSync(certFile), key:readFileSync(keyPath)}};
}
