import assert from "node:assert/strict";
import { parseUniversityRosterCsv } from "../src/lib/universityRoster";
const read = (text: string, currentStudentsOnly=false) =>
  parseUniversityRosterCsv(text, { flexibleHeaders: true, currentStudentsOnly });
for (const field of ["Mat_no", "Matirc No.", "matric_no", "Matric No", "MatricNumber", "Matriculation No.", "Mat. No", "Reg No", "Student ID"]) {
  for (const sep of [",", ";", "\t"]) {
    const r = read("\uFEFFName"+sep+field+"\r\nAda Obi"+sep+"0012");
    assert.equal(r.valid, true, field);
    assert.equal(r.records[0].matricNumber, "0012");
    assert.equal(r.records[0].studentStatus, "unverified");
    assert.equal(r.activeRecordCount, 0);
  }
}
const layout="Timestamp,Username,Full Name,Matric Number,Department,Level,Phone number,";
const row='date,hidden,"Obi, Ada Grace",DE.2024/0101,Law,200,0800,hidden';
const r=read(layout+"\n"+row);
assert.equal(r.valid,true);
assert.deepEqual(r.headers,["full_name","matric_number"]);
assert.equal(r.records[0].fullName,"Obi, Ada Grace");
assert.equal(JSON.stringify(r).includes("hidden"),false);
assert.equal(read(layout+"\n"+row+"\n"+row).rejectedRows[0].code,"DUPLICATE_MATRIC_NUMBER");
assert.equal(read("Name,Mat_no\nAda,01").valid,false);
assert.equal(read("Name,Mat_no,Matirc No\nAda Obi,01,02").valid,false);
assert.equal(read("Username,Mat_no\nAda Obi,01").valid,false);
assert.equal(read("First name,Middle name,Surname,Mat_no\nAda,Joy,Obi,01",true).records[0].fullName,"Ada Joy Obi");
assert.equal(read("Name,Mat_no\nAda Obi,01",true).activeRecordCount,1);
assert.equal(read("Name,Mat_no,Student Status\nAda Obi,01,inactive",true).activeRecordCount,0);
assert.equal(read("Name,Mat_no,Student Status\nAda Obi,01,",true).valid,false);
assert.equal(read("Name,Mat_no,Email Address,Email address,,\nAda Obi,01,a,b").valid,true);
assert.equal(read("Name,Mat_no,Institutional email\nAda Obi,01,ada@example.org").records[0].institutionalEmail,"ada@example.org");
assert.equal(read("Name,Mat_no\nAda,Obi,01").valid,false);
assert.equal(read("Name,Mat_no,Status\nAda Obi,01,maybe").valid,false);
console.log("Flexible roster checks passed");
