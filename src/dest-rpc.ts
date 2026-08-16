/**
 * Thin Pub/Sub RPC. First response wins, or collect all.
 * Destination is clientId or role. Empty dest is broadcast.
 * Persist / resume is later.
 */

export interface RpcDest {
	clientId?: string;
	role?: string;
}

export type RpcMode = 'first' | 'all';

export interface RpcEnvelope {
	kind: 'req' | 'res';
	id: string;
	method?: string;
	params?: unknown;
	result?: unknown;
	error?: string;
	dest?: RpcDest;
	from?: RpcDest;
}

export interface RpcTransport {
	publish(msg: RpcEnvelope): Promise<void>;
	subscribe(fn: (msg: RpcEnvelope) => void): () => void;
}

export interface ChannelRpcOpts {
	clientId?: string;
	role?: string;
	timeoutMs?: number;
}

export class ChannelRpc {
	private handlers = new Map<string, (params: unknown) => unknown | Promise<unknown>>();
	private unsub: () => void;

	constructor(
		private transport: RpcTransport,
		private opts: ChannelRpcOpts = {},
	) {
		this.unsub = transport.subscribe((msg) => {
			void this.onMessage(msg);
		});
	}

	handle(method: string, fn: (params: unknown) => unknown | Promise<unknown>): void {
		this.handlers.set(method, fn);
	}

	async call(
		method: string,
		params?: unknown,
		callOpts?: { dest?: RpcDest; mode?: RpcMode; timeoutMs?: number },
	): Promise<unknown> {
		const id = `rpc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		const mode: RpcMode = callOpts?.mode ?? 'first';
		const timeoutMs = callOpts?.timeoutMs ?? this.opts.timeoutMs ?? 2000;
		const dest = callOpts?.dest;

		const results: unknown[] = [];
		let resolve!: (v: unknown) => void;
		let reject!: (e: Error) => void;
		const done = new Promise<unknown>((res, rej) => {
			resolve = res;
			reject = rej;
		});

		const stop = this.transport.subscribe((msg) => {
			if (msg.kind !== 'res' || msg.id !== id) {
				return;
			}
			if (msg.error) {
				if (mode === 'first') {
					stop();
					reject(new Error(msg.error));
				}
				return;
			}
			if (mode === 'first') {
				stop();
				resolve(msg.result);
				return;
			}
			results.push(msg.result);
		});

		await this.transport.publish({
			kind: 'req',
			id,
			method,
			params,
			dest,
			from: { clientId: this.opts.clientId, role: this.opts.role },
		});

		const timer = setTimeout(() => {
			stop();
			if (mode === 'all') {
				resolve(results);
			} else {
				reject(new Error('rpc timeout'));
			}
		}, timeoutMs);

		try {
			return await done;
		} finally {
			clearTimeout(timer);
			stop();
		}
	}

	close(): void {
		this.unsub();
	}

	private destMatches(dest?: RpcDest): boolean {
		if (!dest || (!dest.clientId && !dest.role)) {
			return true;
		}
		if (dest.clientId && dest.clientId === this.opts.clientId) {
			return true;
		}
		if (dest.role && dest.role === this.opts.role) {
			return true;
		}
		return false;
	}

	private async onMessage(msg: RpcEnvelope): Promise<void> {
		if (msg.kind !== 'req' || !msg.method) {
			return;
		}
		if (!this.destMatches(msg.dest)) {
			return;
		}
		const fn = this.handlers.get(msg.method);
		if (!fn) {
			return;
		}
		try {
			const result = await fn(msg.params);
			await this.transport.publish({
				kind: 'res',
				id: msg.id,
				result,
				from: { clientId: this.opts.clientId, role: this.opts.role },
			});
		} catch (error) {
			await this.transport.publish({
				kind: 'res',
				id: msg.id,
				error: error instanceof Error ? error.message : String(error),
				from: { clientId: this.opts.clientId, role: this.opts.role },
			});
		}
	}
}

/** In-process bus for tests. Ably transport later publishes these as messages. */
export class LoopbackRpcTransport implements RpcTransport {
	private listeners = new Set<(msg: RpcEnvelope) => void>();

	async publish(msg: RpcEnvelope): Promise<void> {
		for (const fn of [...this.listeners]) {
			fn(msg);
		}
	}

	subscribe(fn: (msg: RpcEnvelope) => void): () => void {
		this.listeners.add(fn);
		return () => {
			this.listeners.delete(fn);
		};
	}
}
