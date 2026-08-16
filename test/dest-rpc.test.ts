import { describe, expect, it } from 'vitest';
import { ChannelRpc, LoopbackRpcTransport } from '../src/dest-rpc';

describe('ChannelRpc dest + first/all', () => {
	it('first response wins', async () => {
		const bus = new LoopbackRpcTransport();
		const a = new ChannelRpc(bus, { clientId: 'agent-a', role: 'worker' });
		const b = new ChannelRpc(bus, { clientId: 'agent-b', role: 'worker' });
		const caller = new ChannelRpc(bus, { clientId: 'ui' });
		a.handle('ping', () => 'a');
		b.handle('ping', () => 'b');

		const result = await caller.call('ping', undefined, { mode: 'first', timeoutMs: 200 });
		expect(result === 'a' || result === 'b').toBe(true);
		a.close();
		b.close();
		caller.close();
	});

	it('all collects every matching handler', async () => {
		const bus = new LoopbackRpcTransport();
		const a = new ChannelRpc(bus, { clientId: 'agent-a', role: 'worker' });
		const b = new ChannelRpc(bus, { clientId: 'agent-b', role: 'worker' });
		const caller = new ChannelRpc(bus, { clientId: 'ui' });
		a.handle('ping', () => 'a');
		b.handle('ping', () => 'b');

		const result = (await caller.call('ping', undefined, { mode: 'all', timeoutMs: 50 })) as unknown[];
		expect(result.sort()).toEqual(['a', 'b']);
		a.close();
		b.close();
		caller.close();
	});

	it('dest clientId reaches only that agent', async () => {
		const bus = new LoopbackRpcTransport();
		const a = new ChannelRpc(bus, { clientId: 'agent-a', role: 'worker' });
		const b = new ChannelRpc(bus, { clientId: 'agent-b', role: 'worker' });
		const caller = new ChannelRpc(bus, { clientId: 'ui' });
		a.handle('ping', () => 'a');
		b.handle('ping', () => 'b');

		const result = await caller.call('ping', undefined, { dest: { clientId: 'agent-b' }, mode: 'first', timeoutMs: 200 });
		expect(result).toBe('b');
		a.close();
		b.close();
		caller.close();
	});

	it('dest role reaches that role', async () => {
		const bus = new LoopbackRpcTransport();
		const worker = new ChannelRpc(bus, { clientId: 'w1', role: 'worker' });
		const other = new ChannelRpc(bus, { clientId: 'tool-1', role: 'tools' });
		const caller = new ChannelRpc(bus, { clientId: 'ui' });
		worker.handle('run', () => 'worker');
		other.handle('run', () => 'tools');

		const result = await caller.call('run', undefined, { dest: { role: 'worker' }, mode: 'first', timeoutMs: 200 });
		expect(result).toBe('worker');
		worker.close();
		other.close();
		caller.close();
	});
});
