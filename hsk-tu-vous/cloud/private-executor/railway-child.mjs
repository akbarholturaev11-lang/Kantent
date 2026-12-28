// Spawned only by the Railway HMAC gateway. The service secret is not inherited.
import {createPreviewServer} from './serve.mjs';
import {renderReference} from './render-reference.mjs';
import {createCurrentHandler} from './current-service.mjs';
import {verifyCurrentRelease} from '../private-runner-image/current-release.mjs';
if(typeof process.send!=='function'||process.env.KANTENT_RAILWAY_RUNNER_SHARED_KEY)throw Error('private_child_context');
const server=createPreviewServer({approvedManifestSha:process.env.KANTENT_REFERENCE_MANIFEST_SHA256,render:renderReference,currentHandler:createCurrentHandler({release:verifyCurrentRelease})});
server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
