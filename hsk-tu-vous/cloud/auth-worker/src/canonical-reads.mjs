// Pure edge operations share the same business logic, schema and source catalog as stdio.
// No repository/network access, secondary scheduler, or additional owner consent.
import {z} from 'zod';
import catalog from '../../../content/skill-catalog.json' with {type:'json'};
import locales from '../../../content/languages.json' with {type:'json'};
import {recommendSkillsFromCatalog,skillInputShape} from '../../../scripts/skill-router-core.mjs';

export function registerCanonicalReads(mcp, authorizeRead) {
  mcp.registerTool('recommend_skills', {
    description:'Choose existing Kantent production and editorial skills. Does not edit, render or publish.',
    annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
    inputSchema:z.object({...skillInputShape(z),language:z.enum(Object.keys(locales.languages)).optional()}),
  },authorizeRead(({task,existingEngine})=>recommendSkillsFromCatalog(catalog,task,{existingEngine})));
}
