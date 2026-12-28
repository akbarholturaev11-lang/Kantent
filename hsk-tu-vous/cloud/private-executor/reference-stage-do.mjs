import {DurableObject} from 'cloudflare:workers';
import {PrivateReferenceController} from './reference-stage-controller.mjs';
// Bind only on a separate private staging deployment. No fetch handler, no
// caller-controlled command/path, no public route. Worker calls RPC after
// actual OAuth verification; D1 independently rechecks individual grant.
export class KantentPrivatePreview extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.controller=new PrivateReferenceController(ctx,env);}
 async enqueue(owner){return this.controller.enqueue(owner)}
 async status(owner,digest){return this.controller.status(owner,digest)}
 async alarm(){await this.controller.tick()}
}
