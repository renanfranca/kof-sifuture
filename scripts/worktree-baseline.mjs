#!/usr/bin/env node
import { answer, readHookPayload, sessionId } from './hook-io.mjs';
import { sensorArguments } from './sensor-arguments.mjs';
import { stamp, stampAgent } from './sensor-liveness.mjs';
import { baseline } from './worktree-watch.mjs';

const { root, agent } = sensorArguments();
const payload = await readHookPayload();

baseline(root, sessionId(payload));
stamp(root, 'SessionStart');
stampAgent(root, agent);
if (payload.conversationId) answer({});
