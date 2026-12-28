import {DurableObject} from 'cloudflare:workers';
import {CurrentPreparationBatch} from './current-preparation-batch.mjs';
import {needsPreparationBatch} from './current-preparation-plan-contract.mjs';
import {CurrentBootstrapController} from './current-bootstrap.mjs';
import {attestCurrentGitHubSource} from '../integrations/current-github-source.mjs';
import {PrivateCurrentController} from './current-controller.mjs';
import {PrivateReferenceController} from './reference-stage-controller.mjs';
// Bind only on a separate private staging deployment. No fetch handler, no
// caller-controlled command/path, no public route. Worker calls RPC after
// actual OAuth verification; D1 independently rechecks individual grant.
export class KantentPrivatePreview extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.controller=new PrivateReferenceController(ctx,env);this.current=new PrivateCurrentController(ctx,env,(env.KANTENT_CURRENT_RELEASE_BRANCH||env.KANTENT_CURRENT_RELEASE_COMMIT)?{attestGitSource:({job,sourceRevision,snapshotDigest})=>attestCurrentGitHubSource({config:{branch:env.KANTENT_CURRENT_RELEASE_BRANCH,releaseCommit:env.KANTENT_CURRENT_RELEASE_COMMIT,releaseDigest:env.KANTENT_CURRENT_RELEASE_SHA256},expected:{mode:'private-preview',releaseCommit:env.KANTENT_CURRENT_RELEASE_COMMIT,releaseDigest:sourceRevision,snapshotDigest}})}:{});this.bootstrap=new CurrentBootstrapController(ctx,env);this.batch=new CurrentPreparationBatch(ctx,env,this.current);}
 async enqueue(owner){if(await this.batch.active()||await this.current.active()||await this.bootstrap.active())return{state:'blocked',reason:'current_lane_busy'};return this.controller.enqueue(owner)}
 async enqueueCurrent(owner,args){if(await this.bootstrap.active())return{state:'blocked',reason:'private_current_import_active'};if(needsPreparationBatch(args.name,args.args))return this.batch.enqueue(owner,args);if(await this.batch.active())return{state:'blocked',reason:'preparation_batch_active'};return this.current.enqueue(owner,args)}
 async enqueueCurrentStandalone(owner,args){if(await this.bootstrap.active())return{state:'blocked',reason:'private_current_import_active'};if(await this.batch.active())return{state:'blocked',reason:'preparation_batch_active'};return this.current.enqueueStandalone(owner,args)}
 async enqueueCurrentPreview(owner,args){if(await this.bootstrap.active())return{state:'blocked',reason:'private_current_import_active'};if(await this.batch.active())return{state:'blocked',reason:'preparation_batch_active'};return this.current.enqueuePreview(owner,args)}
 async currentPreviewPart(owner,digest,role,index){return this.current.previewPart(owner,digest,role,index)}
 async bootstrapCurrent(owner){if(await this.batch.active()||await this.current.active())return{state:'blocked',reason:'current_lane_busy'};return this.bootstrap.enqueue(owner)}
 async statusCurrent(owner,digest,scope){return await this.batch.status(owner,digest)??this.current.status(owner,digest,scope,{allowResume:!await this.batch.active()&&!await this.bootstrap.active()})}
 async artifactCurrent(owner,digest,h){return this.current.artifact(owner,digest,h)}
 async status(owner,digest){return this.controller.status(owner,digest)}
 async alarm(){if(await this.bootstrap.active())await this.bootstrap.tick();else if(await this.current.active())await this.current.tick();else if(await this.batch.active())await this.batch.tick();else await this.controller.tick()}
}
