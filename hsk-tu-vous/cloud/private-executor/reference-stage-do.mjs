import {DurableObject} from 'cloudflare:workers';
import {PrivateCurrentController} from './current-controller.mjs';
import {PrivateReferenceController} from './reference-stage-controller.mjs';
// Bind only on a separate private staging deployment. No fetch handler, no
// caller-controlled command/path, no public route. Worker calls RPC after
// actual OAuth verification; D1 independently rechecks individual grant.
export class KantentPrivatePreview extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.controller=new PrivateReferenceController(ctx,env);this.current=new PrivateCurrentController(ctx,env);}
 async enqueue(owner){if(await this.current.active())return{state:'blocked',reason:'current_lane_busy'};return this.controller.enqueue(owner)}
 async enqueueCurrent(owner,args){return this.current.enqueue(owner,args)}
 async statusCurrent(owner,digest,scope){return this.current.status(owner,digest,scope)}
 async artifactCurrent(owner,digest,h){return this.current.artifact(owner,digest,h)}
 async status(owner,digest){return this.controller.status(owner,digest)}
 async alarm(){if(await this.current.active())await this.current.tick();else await this.controller.tick()}
}
