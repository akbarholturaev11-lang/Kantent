import test from "node:test";
import assert from "node:assert/strict";
import { scheduleReceipt } from "./schedule-receipt.mjs";
test("only exact factory schedule counts, never equates an event to a rendered master",()=>{
  const row={id:1,event:"schedule",head_branch:"main",path:".github/workflows/studio-factory.yml",created_at:"2027-01-01T13:25:15Z",conclusion:"success"};
  const wrong=[{...row,event:"workflow_dispatch"},{...row,path:"another.yml"},{...row,head_branch:"other"},{...row,created_at:"2026-12-30T15:00:00Z"}];
  assert.equal(scheduleReceipt("2027-01-01",wrong).status,"no-scheduled-event-observed");
  const actual=scheduleReceipt("2027-01-01",[row,...wrong]); assert.equal(actual.runs.length,1); assert.equal(actual.expected,true); assert.equal(actual.outputVerified,false);
  assert.throws(()=>scheduleReceipt("2027-02-30",[]));
});
