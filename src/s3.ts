// Minimal S3 client: AWS Signature Version 4 over `fetch`.
import { t } from "./i18n";
import { createHash, createHmac } from "crypto";

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  access_key: string;
  secret_key: string;
  prefix: string;
  path_style: boolean;
  /** Sent unsigned when set; some gateways bind each key to one client name. */
  user_agent?: string;
}

export interface RemoteObject {
  key: string;
  size: number;
}

export const MARKDOWN = "text/markdown; charset=utf-8";

type Query = [string, string][];

export function ready(config: S3Config): boolean {
  return [config.endpoint, config.bucket, config.access_key, config.secret_key].every(
    (value) => value.trim() !== "",
  );
}

export const describe = (object: RemoteObject) => `${object.key}  ·  ${object.size} B`;

export const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export async function listObjects(config: S3Config): Promise<RemoteObject[]> {
  const objects: RemoteObject[] = [];
  const prefix = normalizePrefix(config.prefix);
  let token: string | undefined;
  for (let page = 0; page < 40; page++) {
    const query: Query = [["list-type", "2"]];
    if (prefix) query.push(["prefix", prefix]);
    if (token) query.push(["continuation-token", token]);
    const response = await signedRequest(config, "GET", "", query);
    await check(response, t("列出对象失败"), config);
    const xml = await response.text();
    objects.push(...parseList(xml, prefix));
    if (xmlValues(xml, "IsTruncated")[0]?.toLowerCase() !== "true") break;
    token = xmlValues(xml, "NextContinuationToken")[0];
    if (!token) break;
    token = xmlUnescape(token);
  }
  return objects.filter((object) => !object.key.endsWith("/")).sort((a, b) => byCodePoint(a.key, b.key));
}

export async function getObject(config: S3Config, key: string): Promise<Uint8Array> {
  const response = await signedRequest(config, "GET", key, []);
  await check(response, t("下载 {0} 失败", key), config);
  return new Uint8Array(await response.arrayBuffer());
}

export async function putObject(config: S3Config, key: string, body: string, contentType = MARKDOWN) {
  const response = await signedRequest(config, "PUT", key, [], body, contentType);
  await check(response, t("上传 {0} 失败", key), config);
}

async function check(response: Response, what: string, config: S3Config) {
  if (response.ok) return;
  const host = parseEndpoint(config.endpoint).host;
  const hint =
    response.status === 401 && host.endsWith(".cstcloud.cn")
      ? t("（请确认 User-Agent 与创建 AccessKey 时选择的应用一致）")
      : "";
  throw new Error(t("{0}：{1}", what, `HTTP ${response.status}${hint} ${trimBody(await response.text())}`));
}

async function signedRequest(
  config: S3Config,
  method: string,
  key: string,
  query: Query,
  body = "",
  contentType?: string,
): Promise<Response> {
  const region = config.region.trim() || "us-east-1";
  const { host, path, url } = requestTarget(config, key, query);
  const payload = new TextEncoder().encode(body);
  const payloadHash = sha256(payload);
  // 20261229T043300Z
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const date = stamp.slice(0, 8);

  const headers: [string, string][] = [
    ["host", host],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", stamp],
  ];
  if (contentType) headers.push(["content-type", contentType]);
  headers.sort((a, b) => byCodePoint(a[0], b[0]));
  const names = headers.map(([name]) => name).join(";");
  const lines = headers.map(([name, value]) => `${name}:${value.trim()}\n`).join("");
  const canonical = [method, path, canonicalQuery(query), lines, names, payloadHash].join("\n");
  const scope = `${date}/${region}/s3/aws4_request`;
  const toSign = `AWS4-HMAC-SHA256\n${stamp}\n${scope}\n${sha256(canonical)}`;
  const signature = sign(config.secret_key.trim(), date, region, "s3", toSign);

  const sent: Record<string, string> = {
    Authorization: `AWS4-HMAC-SHA256 Credential=${config.access_key.trim()}/${scope}, SignedHeaders=${names}, Signature=${signature}`,
  };
  for (const [name, value] of headers) if (name !== "host") sent[name] = value;
  const agent = config.user_agent?.trim();
  if (agent) {
    if (!/^[\x20-\x7e]+$/.test(agent)) throw new Error(t("User-Agent 只能包含英文字母、数字和半角符号"));
    sent["User-Agent"] = agent;
  }
  return fetch(url, { method, headers: sent, body: method === "PUT" ? payload : undefined });
}

function parseEndpoint(raw: string) {
  const text = raw.trim().replace(/\/+$/, "");
  const at = text.indexOf("://");
  if (at < 0) throw new Error(t("S3 端点需要包含 http:// 或 https://"));
  const scheme = text.slice(0, at).toLowerCase();
  if (scheme !== "http" && scheme !== "https") throw new Error(t("S3 端点只支持 http 或 https"));
  const authority = text.slice(at + 3).split("/")[0].toLowerCase();
  let host = authority;
  let port: number | undefined;
  const colon = authority.lastIndexOf(":");
  const left = authority.slice(0, Math.max(colon, 0));
  if (colon >= 0 && (left.includes("]") || !left.includes(":"))) {
    const digits = authority.slice(colon + 1);
    if (!/^\d+$/.test(digits) || Number(digits) > 65535) throw new Error(t("S3 端点端口无效"));
    host = left;
    port = Number(digits);
  }
  if (!host) throw new Error(t("S3 端点缺少主机名"));
  const usual = scheme === "https" ? 443 : 80;
  return { scheme, host: port !== undefined && port !== usual ? `${host}:${port}` : host };
}

export function requestTarget(config: S3Config, key: string, query: Query) {
  const endpoint = parseEndpoint(config.endpoint);
  const bucket = config.bucket.trim();
  const object = uriEncode(key, false);
  let host = endpoint.host;
  let path: string;
  if (config.path_style) {
    path = `/${uriEncode(bucket, true)}${key ? `/${object}` : ""}`;
  } else {
    host = `${bucket}.${host}`.toLowerCase();
    path = `/${object}`;
  }
  const search = canonicalQuery(query);
  return { host, path, url: `${endpoint.scheme}://${host}${path}${search ? `?${search}` : ""}` };
}

function canonicalQuery(query: Query) {
  return query
    .map(([key, value]) => [uriEncode(key, true), uriEncode(value, true)])
    .sort((a, b) => byCodePoint(a[0], b[0]) || byCodePoint(a[1], b[1]))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

export function uriEncode(input: string, encodeSlash: boolean) {
  const encoded = encodeURIComponent(input).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return encodeSlash ? encoded : encoded.replaceAll("%2F", "/");
}

export const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");

const hmac = (key: string | Uint8Array, data: string) => createHmac("sha256", key).update(data).digest();

export function sign(secret: string, date: string, region: string, service: string, toSign: string) {
  let key: string | Uint8Array = `AWS4${secret}`;
  for (const part of [date, region, service, "aws4_request"]) key = hmac(key, part);
  return createHmac("sha256", key).update(toSign).digest("hex");
}

const normalizePrefix = (prefix: string) => prefix.trim().replace(/^\/+|\/+$/g, "");

function parseList(xml: string, prefix: string): RemoteObject[] {
  const sizes = xmlValues(xml, "Size");
  const objects: RemoteObject[] = [];
  xmlValues(xml, "Key").forEach((raw, index) => {
    const key = xmlUnescape(raw);
    if (prefix && !key.startsWith(prefix)) return;
    objects.push({ key, size: Number(sizes[index]) || 0 });
  });
  return objects;
}

function xmlValues(xml: string, tag: string) {
  return [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => m[1]);
}

const ENTITIES: Record<string, string> = { quot: '"', apos: "'", lt: "<", gt: ">", amp: "&" };

function xmlUnescape(value: string) {
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|quot|apos|lt|gt|amp);/g, (_, name: string) => {
    if (name[0] !== "#") return ENTITIES[name];
    return String.fromCodePoint(name[1] === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
  });
}

function trimBody(body: string) {
  const compact = body.split(/\s+/).filter(Boolean).join(" ");
  return compact.length > 180 ? `${compact.slice(0, 180)}…` : compact;
}

export function objectKey(prefix: string, relative: string) {
  const root = normalizePrefix(prefix);
  const rest = relative.replace(/^\/+/, "");
  return root ? `${root}/${rest}` : rest;
}

export function relativeFromKey(prefix: string, key: string): string | null {
  const root = normalizePrefix(prefix);
  const rest = !root ? key : key.startsWith(`${root}/`) ? key.slice(root.length + 1) : "";
  return !rest || rest.includes("..") ? null : rest;
}
