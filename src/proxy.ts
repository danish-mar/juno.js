import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import * as http from 'http';
import type { AxiosProxyConfig } from 'axios';
import { ProxyOptions } from './types';

/**
 * Builds an HTTP(S)/SOCKS proxy agent from structured options. The protocol
 * selects the implementation; credentials, if present, are encoded into the
 * proxy URL.
 */
export function buildProxyAgent(proxy: ProxyOptions): http.Agent {
    const protocol = proxy.protocol ?? 'http';
    const auth = proxy.auth
        ? `${encodeURIComponent(proxy.auth.username)}:${encodeURIComponent(proxy.auth.password)}@`
        : '';
    const url = `${protocol}://${auth}${proxy.host}:${proxy.port}`;
    return protocol === 'socks4' || protocol === 'socks5'
        ? new SocksProxyAgent(url)
        : new HttpsProxyAgent(url);
}

/**
 * Converts ProxyOptions to axios's built-in proxy config format (HTTP/HTTPS only).
 * Returns null for SOCKS proxies — those require a custom agent which is
 * incompatible with axios-cookiejar-support.
 */
export function toAxiosProxy(proxy: ProxyOptions): AxiosProxyConfig | null {
    const protocol = proxy.protocol ?? 'http';
    if (protocol === 'socks4' || protocol === 'socks5') return null;
    return {
        protocol,
        host: proxy.host,
        port: proxy.port,
        ...(proxy.auth && { auth: { username: proxy.auth.username, password: proxy.auth.password } }),
    };
}

const SUPPORTED_PROTOCOLS = ['http', 'https', 'socks4', 'socks5'] as const;

/**
 * Parses a proxy URL string (e.g. `http://user:pass@host:8080`,
 * `socks5://host:1080`) into structured {@link ProxyOptions}.
 *
 * @throws If the protocol is unsupported or the port is missing/invalid.
 */
export function parseProxyUrl(url: string): ProxyOptions {
    const parsed = new URL(url);
    const protocol = parsed.protocol.replace(/:$/, '') as ProxyOptions['protocol'];
    if (!protocol || !(SUPPORTED_PROTOCOLS as readonly string[]).includes(protocol)) {
        throw new Error(`Unsupported proxy protocol "${protocol}". Use one of: ${SUPPORTED_PROTOCOLS.join(', ')}.`);
    }
    const port = Number(parsed.port);
    if (!port) {
        throw new Error(`Proxy URL "${url}" is missing a port.`);
    }
    const options: ProxyOptions = { protocol, host: parsed.hostname, port };
    if (parsed.username) {
        options.auth = {
            username: decodeURIComponent(parsed.username),
            password: decodeURIComponent(parsed.password),
        };
    }
    return options;
}
