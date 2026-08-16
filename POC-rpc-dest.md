# POC — Pub/Sub RPC dest + first/all

Branch: `poc/rpc-dest`

Not in the core Pub/Sub SDK yet. This is the API we can lift there later. AIT sits on it.

```ts
const rpc = new ChannelRpc(transport, { clientId: 'agent-1', role: 'worker' })
rpc.handle('cancel', (params) => { /* stop the run */ })

await rpc.call('cancel', { run: 'turn-1' }, { dest: { clientId: 'agent-1' }, mode: 'first' })
await rpc.call('status', {}, { dest: { role: 'worker' }, mode: 'all', timeoutMs: 200 })
```

| Option | Meaning |
|---|---|
| `mode: 'first'` | First response wins. Later replies are ignored. |
| `mode: 'all'` | Collect replies until timeout. |
| `dest.clientId` | Only that connection identity handles the call. |
| `dest.role` | Only handlers with that role handle the call. |
| empty dest | Broadcast. Anyone with the method may reply. |

The request is **not** the user bubble. Persist / multi-region is later.

```bash
npm test -- dest-rpc
```
