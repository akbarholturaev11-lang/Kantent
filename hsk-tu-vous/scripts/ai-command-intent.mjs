// Shared original bounded grammar; parsing alone establishes no authority.
export function parseOwnerCommand(command){
  if(typeof command!=="string"||command.length>180)throw Error("Direct owner command required");
  let text=command.trim().toLowerCase().replace(/[‘’ʻʼ`]/g,"'").replace(/[.?!]$/,"").replace(/ +/g," ");
  const scope=text.match(/^(uz|tj|tg|ru)(?:'ni|ni| ishlarini)? /);
  if(scope)text=text.slice(scope[0].length);
  const rules=[
    ["pause",/^to'xtat$/],["resume",/^davom et$/],
    ["week",/^(?:keyingi )?haftani tayyorla$/],
    ["status",/^(?:holat(?: va sarf)?|sarf|xarajat|faqat tekshir)$/],
    ["shop",/^(?:faqat )?shop(?:'ni|ni| uchun savdoni)? (?:tekshir|tahlil qil)$/],
    ["learning",/^(?:qaysi video pro olib keldi|hsk ai(?:'ni|ni)? tekshir)$/],
    ["analytics",/^(?:faqat tahlil qil|nima foyda berdi|qaysi kontent pul olib keldi)$/],
  ];
  const action=rules.find(([,pattern])=>pattern.test(text))?.[0];
  if(!action)throw Error("Unrecognized or compound request. No action taken.");
  const language=scope?.[1]==="tj"?"tg":scope?.[1]??"all";
  return {action,language,project:action==="shop"?"shop":action==="learning"?"hsk-ai":action==="analytics"?"all":"kantent",
    readOnly:!["pause","resume","week"].includes(action),budget:0,publicationAuthorized:false};
}
export function commandIntent({source,command}){
  if(source!=="owner")throw Error("Direct owner command required");
  return parseOwnerCommand(command);
}
